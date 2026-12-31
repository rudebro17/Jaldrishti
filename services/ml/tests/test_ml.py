import numpy as np
from fastapi.testclient import TestClient
from pathlib import Path
import pytest

from app.anomaly import detect_sensor_anomaly
from app.forecaster import compute_forecast
from app.inference import run_ml_inference
from app.main import create_app
from app.model_loader import load_rf_bundle
from app.routers import get_model_bundle
from app.schemas import PredictRequest, PredictSensors
from train_phase1 import generate_synthetic_episodes


def test_anomaly_validity_jumps_and_frozen_probe():
    # 1. Validity limits (-127, 85)
    r1 = detect_sensor_anomaly(PredictSensors(temp_c=-127.0, do_mg_l=6.0, ph=7.2, tds_ppm=320))
    assert r1.anomaly_flag and r1.anomaly_sensor == "temp_c"

    r2 = detect_sensor_anomaly(PredictSensors(temp_c=85.0, do_mg_l=6.0, ph=7.2, tds_ppm=320))
    assert r2.anomaly_flag and r2.anomaly_sensor == "temp_c"

    # 2. Jumps per minute (pH > 1.5, Temp > 4.0, DO > 3.5)
    prev = PredictSensors(temp_c=27.0, do_mg_l=6.0, ph=7.0, tds_ppm=320)
    assert detect_sensor_anomaly(PredictSensors(temp_c=27.0, do_mg_l=6.0, ph=8.7, tds_ppm=320), prev, 60.0).anomaly_sensor == "ph"
    assert detect_sensor_anomaly(PredictSensors(temp_c=31.5, do_mg_l=6.0, ph=7.0, tds_ppm=320), prev, 60.0).anomaly_sensor == "temp_c"
    assert detect_sensor_anomaly(PredictSensors(temp_c=27.0, do_mg_l=2.0, ph=7.0, tds_ppm=320), prev, 60.0).anomaly_sensor == "do_mg_l"

    # 3. Short-window quantised DO (e.g. 10 min) must NOT be called frozen
    short_window = [{"t_ms": i * 120_000, "temp_c": 27.0 + i * 0.1, "do_mg_l": 6.0, "ph": 7.2} for i in range(6)]
    assert not detect_sensor_anomaly(PredictSensors(temp_c=27.5, do_mg_l=6.0, ph=7.2, tds_ppm=320), recent_window=short_window).anomaly_flag

    # 4. Frozen DO over >= 30 min while temp and pH change -> flagged!
    long_window = [{"t_ms": i * 360_000, "temp_c": 27.0 + i * 0.1, "do_mg_l": 6.0, "ph": 7.2 + i * 0.01} for i in range(6)]
    res_frozen = detect_sensor_anomaly(PredictSensors(temp_c=27.5, do_mg_l=6.0, ph=7.2, tds_ppm=320), recent_window=long_window)
    assert res_frozen.anomaly_flag and res_frozen.anomaly_sensor == "do_mg_l"


def test_suspect_do_turns_air_on_and_suppresses_other_ml_actions():
    bundle = load_rf_bundle()
    req = PredictRequest(
        node_id="sim_tank",
        species="tilapia",
        sensors=PredictSensors(temp_c=27.5, do_mg_l=25.0, ph=7.2, tds_ppm=320),
    )
    ml = run_ml_inference(req, 1_000_000, bundle)
    assert ml.anomaly_flag is True
    assert ml.anomaly_sensor == "do_mg_l"
    assert ml.ml_actions.air_pump == 1
    assert ml.ml_actions.heater == 0


def test_do_fall_raises_warning_before_crossing_do_min():
    # DO falling from 5.6 -> 4.9 over 60 min (still > do_min=4.5!)
    t0 = 1_000_000
    hist = [(t0 + i * 300_000, 5.6 - i * (0.7 / 12.0)) for i in range(13)]
    fc = compute_forecast(
        do_now=hist[-1][1],
        temp_now=27.5,
        do_history=hist,
        temp_history=[(t, 27.5) for t, _ in hist],
        do_min=4.5,
        temp_min=25.0,
    )
    assert hist[-1][1] > 4.5
    assert fc.forecast_alert is True
    assert fc.ml_air_pump == 1
    assert fc.do_forecast_1h is not None and fc.do_forecast_1h < 4.5


def test_insufficient_data_or_relay_distortion():
    t0 = 1_000_000
    short_hist = [(t0, 5.5), (t0 + 300_000, 5.3), (t0 + 600_000, 5.1)]
    fc_short = compute_forecast(5.1, 27.5, short_hist, [], 4.5, 25.0)
    assert fc_short.insufficient_data is True
    assert fc_short.forecast_message == "insufficient data"

    long_hist = [(t0 + i * 300_000, 5.5 - i * 0.05) for i in range(13)]
    fc_relay = compute_forecast(4.9, 27.5, long_hist, [], 4.5, 25.0, relay_changed_in_window=True)
    assert fc_relay.insufficient_data is True
    assert fc_relay.forecast_message == "insufficient data"


def test_checksum_mismatch_falls_back_to_physics(tmp_path: Path):
    bad_sha = tmp_path / "bad.sha256"
    bad_sha.write_text("0" * 64 + "  nh3_rf_v1.joblib\n", encoding="utf-8")
    real_model = Path(__file__).resolve().parents[1] / "models" / "nh3_rf_v1.joblib"
    bundle = load_rf_bundle(model_path=real_model, sha_path=bad_sha)
    assert bundle.model_loaded is False
    assert bundle.model_version == "physics-v1"


def test_deterministic_synthetic_generation_and_contract_endpoints(monkeypatch: pytest.MonkeyPatch):
    r1 = generate_synthetic_episodes(num_episodes=10, steps_per_ep=10, seed=42)
    r2 = generate_synthetic_episodes(num_episodes=10, steps_per_ep=10, seed=42)
    assert r1 == r2

    from firebase_admin import auth as fb_auth
    monkeypatch.setattr(fb_auth, "verify_id_token", lambda _tok: {"uid": "u1", "role": "viewer"})
    app = create_app()
    get_model_bundle.cache_clear()
    client = TestClient(app)

    h = client.get("/api/v1/health")
    assert h.status_code == 200
    assert h.json()["model_loaded"] is True

    mi = client.get("/api/v1/model-info")
    assert mi.status_code == 200
    assert mi.json()["status"] == "not validated on a real tank"
    assert mi.json()["model_version"] == "rf-v1"

    pred = client.post(
        "/api/v1/predict",
        headers={"Authorization": "Bearer ok"},
        json={
            "node_id": "sim_tank",
            "species": "tilapia",
            "sensors": {"temp_c": 28.4, "do_mg_l": 5.1, "ph": 7.4, "tds_ppm": 350},
            "feed_24h_g": 20,
            "protein_pct": 40,
            "tank_volume_L": 500,
        },
    )
    assert pred.status_code == 200
    assert pred.json()["model_version"] == "rf-v1"
