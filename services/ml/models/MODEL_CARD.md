# JalDrishti Phase 1 Model Card (`rf-v1`)

**Status:** **NOT VALIDATED ON A REAL TANK** (trained and evaluated on **SYNTHETIC** episode data only).

## 1. Model & Features
- **Algorithm:** `RandomForestRegressor(n_estimators=100, max_depth=10, random_state=42)` predicting effective `TAN (mg/L)`.
- **Hybrid Chemistry:** `NH3 (mg/L) = max(0, tan_est) * f_NH3(temp_c, ph)` via Emerson et al. (1975).
- **Features:** `temp_c, do_mg_l, ph, tds_ppm, delta_tan_24h_mg_l, hours_since_feed, delta_do_1h`
- **Split:** Whole-episode split (`64` train episodes / `1920` rows; `16` held-out test episodes / `480` rows; seed `42`).
- **Observation Noise:** Temp ±0.15 °C, DO ±0.20 mg/L, pH ±0.05, TDS ±5.0 ppm.
- **Artifact SHA-256:** `d5cabaf75e6af94e6e726daa90d17ffdc7fd823cb0c0d717a1a71e954310fa27`

## 2. Held-Out Synthetic Metrics (NH3 / TAN)
| Model | TAN MAE (mg/L) | TAN RMSE (mg/L) | NH3 MAE (mg/L) |
| --- | ---: | ---: | ---: |
| RandomForest (`rf-v1`) | 0.07856 | 0.1109 | 0.002362 |
| Retention Heuristic | 0.3536 | — | 0.020619 |

## 3. Forecaster Backtest vs Persistence (`SYNTHETIC`)
| Metric | Forecaster | Persistence Baseline |
| --- | ---: | ---: |
| 1h DO MAE (mg/L) | 0.2091 | 0.7871 |
| 3h DO MAE (mg/L) | 0.4599 | 1.6568 |
| Missed Crashes | 0 | — |
| False Alarms | 0 | — |
| Mean Warning Lead Time (min) | 74.5 | — |

## 4. External Dataset Inspection (Zambrano et al., 2021)
- Inspected `https://github.com/SmartSystems-UniAndes/FishFarming`: contains `On-Site Measurements.xlsx` and `Characterization Measurements.xlsx`; **no `LICENSE` file** is present in the GitHub repository.
- `On-Site Measurements.xlsx` contains manual twice-daily measurements (`Oxigeno disuelto`, `pH`, `Cond. Eléctrica (µS/cm)`, `Temperatura estanque`, `Amonio NH3/NH4`, `Nitrito`, `Alcalinidad`) and **does not** contain `feed_grams`, `hours_since_feed`, or `delta_do_1h`, so no missing features were invented or merged into the 7-feature model.

## 5. Limitations & Safety Fallback
- Not validated on a real tank; pilot drop-kit validation is required before relying on absolute NH3 values.
- If `nh3_rf_v1.joblib` fails to load or fails SHA-256 verification, the service falls back to `physics-v1`.
- Hard safety rules in `packages/core` and ESP32 firmware never depend on ML.
