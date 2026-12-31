"""
Reproducible Phase 1 ML Training & Backtest Pipeline.
Run from services/ml:
    python train_phase1.py
Outputs:
    models/nh3_rf_v1.joblib
    models/nh3_rf_v1.sha256
    models/metrics.json
    models/MODEL_CARD.md
"""

import json
import math
from pathlib import Path
import joblib
import numpy as np
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, root_mean_squared_error

from app.forecaster import compute_forecast
from app.model_loader import sha256_file
from app.physics import calculate_f_nh3, get_fallback_tan_retention

SEED = 42
MODELS_DIR = Path(__file__).resolve().parent / "models"
FEATURES = [
    "temp_c",
    "do_mg_l",
    "ph",
    "tds_ppm",
    "delta_tan_24h_mg_l",
    "hours_since_feed",
    "delta_do_1h",
]


def generate_synthetic_episodes(num_episodes: int = 80, steps_per_ep: int = 30, seed: int = SEED):
    """
    Generate synthetic aquaculture episodes with stated Gaussian noise:
    temp +/- 0.15 C, do +/- 0.20 mg/L, ph +/- 0.05, tds +/- 5 ppm.
    """
    rng = np.random.default_rng(seed)
    scenarios = ["normal", "post_feed", "low_do_stall", "high_ph_jump"]
    rows: list[dict] = []

    for ep in range(num_episodes):
        scen = scenarios[ep % len(scenarios)]
        temp = float(rng.uniform(24.0, 31.0))
        do = float(rng.uniform(5.5, 7.2)) if scen != "low_do_stall" else float(rng.uniform(2.5, 4.0))
        ph = float(rng.uniform(6.9, 7.6)) if scen != "high_ph_jump" else float(rng.uniform(7.9, 8.6))
        tds = float(rng.uniform(280.0, 480.0))
        delta_tan_24h = float(rng.uniform(0.8, 3.2))

        for step in range(steps_per_ep):
            hours_since_feed = 0.2 + step * (5.0 / 60.0)
            if scen == "post_feed":
                do = max(1.8, do - 0.08 + float(rng.normal(0, 0.04)))
                delta_do_1h = -0.96
            elif scen == "low_do_stall":
                do = max(1.5, min(4.2, do + float(rng.normal(0, 0.06))))
                delta_do_1h = float(rng.normal(-0.15, 0.08))
            elif scen == "high_ph_jump":
                ph = min(8.9, ph + 0.015 + float(rng.normal(0, 0.01)))
                delta_do_1h = float(rng.normal(0.0, 0.08))
            else:
                do = max(4.5, min(8.5, do + float(rng.normal(0, 0.05))))
                delta_do_1h = float(rng.normal(0.0, 0.06))

            # Stated observation noise
            obs_temp = float(np.clip(temp + rng.normal(0, 0.15), 15.0, 40.0))
            obs_do = float(np.clip(do + rng.normal(0, 0.20), 0.2, 14.0))
            obs_ph = float(np.clip(ph + rng.normal(0, 0.05), 5.5, 9.5))
            obs_tds = float(np.clip(tds + rng.normal(0, 5.0), 50.0, 2000.0))

            # True latent effective TAN (biofilter clearance depends on DO, temp, and post-feed pulse)
            base_ret = get_fallback_tan_retention(obs_do)
            post_feed_pulse = 0.25 * math.exp(-0.5 * ((hours_since_feed - 1.5) / 0.8) ** 2)
            temp_boost = 1.0 - 0.015 * (obs_temp - 27.0)
            true_tan = max(0.0, delta_tan_24h * np.clip((base_ret + post_feed_pulse) * temp_boost, 0.08, 0.95) + float(rng.normal(0, 0.03)))
            true_nh3 = true_tan * calculate_f_nh3(obs_temp, obs_ph)

            rows.append(
                {
                    "episode": ep,
                    "scenario": scen,
                    "temp_c": obs_temp,
                    "do_mg_l": obs_do,
                    "ph": obs_ph,
                    "tds_ppm": obs_tds,
                    "delta_tan_24h_mg_l": delta_tan_24h,
                    "hours_since_feed": hours_since_feed,
                    "delta_do_1h": delta_do_1h,
                    "true_tan": true_tan,
                    "true_nh3": true_nh3,
                }
            )

    return rows


def backtest_forecaster_synthetic(seed: int = SEED) -> dict:
    """
    Backtest forecaster.py against persistence baseline on held-out synthetic episodes.
    """
    rng = np.random.default_rng(seed + 100)
    do_min = 4.5
    episodes = [
        ("do_fall", 6.2, -0.55),
        ("do_crash", 6.2, -1.80),
        ("post_feed", 5.8, -0.70),
        ("normal", 6.4, 0.02),
    ]

    f_err_1h, f_err_3h = [], []
    p_err_1h, p_err_3h = [], []
    missed_crashes = 0
    false_alarms = 0
    lead_times_min: list[float] = []

    for idx in range(20):
        scen, start_do, base_slope = episodes[idx % len(episodes)]
        # 5-min steps for 5 hours (60 steps)
        times = [i * 300_000 for i in range(60)]
        dos = []
        cur = start_do
        for _ in times:
            cur = max(0.5, min(12.0, cur + base_slope * (5.0 / 60.0) + float(rng.normal(0, 0.04))))
            dos.append(cur)

        crashed = any(d < do_min for d in dos)
        alerted_before_cross = False
        first_cross_idx = next((i for i, d in enumerate(dos) if d < do_min), None)
        first_alert_idx = None

        for i in range(12, 24):  # evaluate after 60 min history, with 1h (12 steps) & 3h (36 steps) ahead available
            hist = list(zip(times[i - 12 : i + 1], dos[i - 12 : i + 1]))
            res = compute_forecast(
                do_now=dos[i],
                temp_now=27.5,
                do_history=hist,
                temp_history=[(t, 27.5) for t, _ in hist],
                do_min=do_min,
                temp_min=25.0,
                hours_since_feed=1.5 if scen == "post_feed" else None,
                delta_tan_24h_mg_l=1.5 if scen == "post_feed" else 0.0,
                local_hour=14,
            )
            if res.do_forecast_1h is None or res.do_forecast_3h is None:
                continue

            if res.forecast_alert and first_alert_idx is None:
                first_alert_idx = i
                if first_cross_idx is not None and i < first_cross_idx:
                    alerted_before_cross = True

            actual_1h = dos[i + 12]
            actual_3h = dos[i + 36]
            f_err_1h.append(abs(res.do_forecast_1h - actual_1h))
            f_err_3h.append(abs(res.do_forecast_3h - actual_3h))
            p_err_1h.append(abs(dos[i] - actual_1h))
            p_err_3h.append(abs(dos[i] - actual_3h))

        if crashed and not alerted_before_cross and (first_cross_idx is None or first_cross_idx > 12):
            missed_crashes += 1
        if not crashed and first_alert_idx is not None:
            false_alarms += 1
        if crashed and first_alert_idx is not None and first_cross_idx is not None and first_alert_idx < first_cross_idx:
            lead_times_min.append((first_cross_idx - first_alert_idx) * 5.0)

    return {
        "label": "SYNTHETIC",
        "episodes_evaluated": 20,
        "forecaster_mae_1h": round(float(np.mean(f_err_1h)), 4),
        "forecaster_mae_3h": round(float(np.mean(f_err_3h)), 4),
        "persistence_mae_1h": round(float(np.mean(p_err_1h)), 4),
        "persistence_mae_3h": round(float(np.mean(p_err_3h)), 4),
        "missed_crashes": missed_crashes,
        "false_alarms": false_alarms,
        "mean_warning_lead_min": round(float(np.mean(lead_times_min)), 1) if lead_times_min else 0.0,
    }


def main():
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    rows = generate_synthetic_episodes(num_episodes=80, steps_per_ep=30, seed=SEED)

    # Split by whole episode (64 train, 16 held-out test)
    train_rows = [r for r in rows if r["episode"] < 64]
    test_rows = [r for r in rows if r["episode"] >= 64]

    X_train = np.array([[r[f] for f in FEATURES] for r in train_rows])
    y_train = np.array([r["true_tan"] for r in train_rows])
    X_test = np.array([[r[f] for f in FEATURES] for r in test_rows])
    y_test_tan = np.array([r["true_tan"] for r in test_rows])
    y_test_nh3 = np.array([r["true_nh3"] for r in test_rows])

    rf = RandomForestRegressor(n_estimators=100, max_depth=10, random_state=SEED)
    rf.fit(X_train, y_train)

    pred_tan = np.maximum(0.0, rf.predict(X_test))
    pred_nh3 = np.array([
        t * calculate_f_nh3(r["temp_c"], r["ph"]) for t, r in zip(pred_tan, test_rows)
    ])

    # Retention heuristic comparison on same held-out episodes
    heur_tan = np.array([
        r["delta_tan_24h_mg_l"] * get_fallback_tan_retention(r["do_mg_l"]) for r in test_rows
    ])
    heur_nh3 = np.array([
        t * calculate_f_nh3(r["temp_c"], r["ph"]) for t, r in zip(heur_tan, test_rows)
    ])

    backtest = backtest_forecaster_synthetic(seed=SEED)

    model_path = MODELS_DIR / "nh3_rf_v1.joblib"
    sha_path = MODELS_DIR / "nh3_rf_v1.sha256"
    metrics_path = MODELS_DIR / "metrics.json"
    card_path = MODELS_DIR / "MODEL_CARD.md"

    joblib.dump(rf, model_path)
    digest = sha256_file(model_path)
    sha_path.write_text(f"{digest}  nh3_rf_v1.joblib\n", encoding="utf-8")

    metrics = {
        "label": "SYNTHETIC",
        "model_version": "rf-v1",
        "seed": SEED,
        "train_rows": len(train_rows),
        "test_rows": len(test_rows),
        "train_episodes": 64,
        "test_episodes": 16,
        "rf_tan_mae": round(float(mean_absolute_error(y_test_tan, pred_tan)), 5),
        "rf_tan_rmse": round(float(root_mean_squared_error(y_test_tan, pred_tan)), 5),
        "rf_nh3_mae": round(float(mean_absolute_error(y_test_nh3, pred_nh3)), 6),
        "heuristic_tan_mae": round(float(mean_absolute_error(y_test_tan, heur_tan)), 5),
        "heuristic_nh3_mae": round(float(mean_absolute_error(y_test_nh3, heur_nh3)), 6),
        "forecaster_backtest": backtest,
        "sha256": digest,
        "zambrano_notes": "Inspected SmartSystems-UniAndes/FishFarming: no LICENSE file; On-Site Measurements.xlsx lacks feed_grams/hours_since_feed/delta_do_1h, so not merged into 7-feature RF.",
    }
    metrics_path.write_text(json.dumps(metrics, indent=2), encoding="utf-8")

    card = f"""# JalDrishti Phase 1 Model Card (`rf-v1`)

**Status:** **NOT VALIDATED ON A REAL TANK** (trained and evaluated on **SYNTHETIC** episode data only).

## 1. Model & Features
- **Algorithm:** `RandomForestRegressor(n_estimators=100, max_depth=10, random_state=42)` predicting effective `TAN (mg/L)`.
- **Hybrid Chemistry:** `NH3 (mg/L) = max(0, tan_est) * f_NH3(temp_c, ph)` via Emerson et al. (1975).
- **Features:** `{", ".join(FEATURES)}`
- **Split:** Whole-episode split (`64` train episodes / `{len(train_rows)}` rows; `16` held-out test episodes / `{len(test_rows)}` rows; seed `{SEED}`).
- **Observation Noise:** Temp ±0.15 °C, DO ±0.20 mg/L, pH ±0.05, TDS ±5.0 ppm.
- **Artifact SHA-256:** `{digest}`

## 2. Held-Out Synthetic Metrics (NH3 / TAN)
| Model | TAN MAE (mg/L) | TAN RMSE (mg/L) | NH3 MAE (mg/L) |
| --- | ---: | ---: | ---: |
| RandomForest (`rf-v1`) | {metrics['rf_tan_mae']} | {metrics['rf_tan_rmse']} | {metrics['rf_nh3_mae']} |
| Retention Heuristic | {metrics['heuristic_tan_mae']} | — | {metrics['heuristic_nh3_mae']} |

## 3. Forecaster Backtest vs Persistence (`SYNTHETIC`)
| Metric | Forecaster | Persistence Baseline |
| --- | ---: | ---: |
| 1h DO MAE (mg/L) | {backtest['forecaster_mae_1h']} | {backtest['persistence_mae_1h']} |
| 3h DO MAE (mg/L) | {backtest['forecaster_mae_3h']} | {backtest['persistence_mae_3h']} |
| Missed Crashes | {backtest['missed_crashes']} | — |
| False Alarms | {backtest['false_alarms']} | — |
| Mean Warning Lead Time (min) | {backtest['mean_warning_lead_min']} | — |

## 4. External Dataset Inspection (Zambrano et al., 2021)
- Inspected `https://github.com/SmartSystems-UniAndes/FishFarming`: contains `On-Site Measurements.xlsx` and `Characterization Measurements.xlsx`; **no `LICENSE` file** is present in the GitHub repository.
- `On-Site Measurements.xlsx` contains manual twice-daily measurements (`Oxigeno disuelto`, `pH`, `Cond. Eléctrica (µS/cm)`, `Temperatura estanque`, `Amonio NH3/NH4`, `Nitrito`, `Alcalinidad`) and **does not** contain `feed_grams`, `hours_since_feed`, or `delta_do_1h`, so no missing features were invented or merged into the 7-feature model.

## 5. Limitations & Safety Fallback
- Not validated on a real tank; pilot drop-kit validation is required before relying on absolute NH3 values.
- If `nh3_rf_v1.joblib` fails to load or fails SHA-256 verification, the service falls back to `physics-v1`.
- Hard safety rules in `packages/core` and ESP32 firmware never depend on ML.
"""
    card_path.write_text(card, encoding="utf-8")
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
