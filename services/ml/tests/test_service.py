import json
from pathlib import Path
from typing import Any
from fastapi.testclient import TestClient
import pytest

from app.auth import ApiError
from app.config import get_settings
from app.main import create_app
from app.physics import (
    calculate_daily_tan_kg,
    calculate_delta_tan_mg_l,
    calculate_f_nh3,
    calculate_nh3_mg_l,
    calculate_pka,
    get_fallback_tan_retention,
)
from app.routers import get_repo
from app.worker import run_tick


class FakeRepo:
    def __init__(self, nodes: dict[str, dict[str, Any]], raise_on_list: bool = False):
        self.nodes = nodes
        self.raise_on_list = raise_on_list
        self.ml_writes: dict[str, dict[str, Any]] = {}
        self.audit_docs: dict[str, dict[str, dict[str, Any]]] = {}
        self.deleted_events: list[tuple[str, str]] = []
        self.telemetry_days: dict[str, dict[str, list[dict[str, Any]]]] = {}
        self.feed_24h: tuple[float, float] = (20.0, 40.0)
        self.alerts: dict[str, list[dict[str, Any]]] = {}

    def list_node_ids(self) -> list[str]:
        if self.raise_on_list:
            raise RuntimeError("Simulated Firebase outage")
        return sorted(self.nodes.keys())

    def get_node_rtdb(self, node_id: str) -> dict[str, Any]:
        return self.nodes.get(node_id, {})

    def write_ml_latest(self, node_id: str, ml_payload: dict[str, Any]) -> None:
        self.ml_writes[node_id] = ml_payload

    def migrate_event_to_audit(self, node_id: str, event_id: str, audit_doc: dict[str, Any]) -> None:
        self.audit_docs.setdefault(node_id, {})[event_id] = audit_doc
        self.deleted_events.append((node_id, event_id))
        events = self.nodes.get(node_id, {}).get("events")
        if isinstance(events, dict) and event_id in events:
            del events[event_id]

    def append_telemetry_point_tx(self, node_id: str, day_key: str, point: dict[str, Any]) -> bool:
        bucket = int(point["t_ms"]) // 300_000
        days = self.telemetry_days.setdefault(node_id, {})
        points = days.setdefault(day_key, [])
        for existing in points:
            if int(existing["t_ms"]) // 300_000 == bucket:
                return False
        points.append(point)
        return True

    def get_recent_feed_24h(self, node_id: str, since_ms: int) -> tuple[float, float]:
        return self.feed_24h

    def get_recent_alerts(self, node_id: str, since_ms: int) -> list[dict[str, Any]]:
        return [a for a in self.alerts.get(node_id, []) if int(a.get("timestamp", 0)) >= since_ms]

    def create_alert(self, node_id: str, alert_doc: dict[str, Any]) -> None:
        self.alerts.setdefault(node_id, []).append(alert_doc)

    def get_recent_audit_entries(self, node_id: str, limit_n: int = 3) -> list[dict[str, Any]]:
        return list(self.audit_docs.get(node_id, {}).values())[:limit_n]

    def get_latest_feed_timestamp_ms(self, node_id: str) -> int | None:
        return None

    def get_telemetry_day_points(self, node_id: str, day_key: str) -> list[dict[str, Any]]:
        return self.telemetry_days.get(node_id, {}).get(day_key, [])


@pytest.fixture(autouse=True)
def _env_setup(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("TICK_SECRET", "super-secret-tick-token")
    monkeypatch.setenv("ALLOWED_ORIGINS", "http://localhost:5173")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def test_chemistry_parity_with_shared_vectors():
    repo_root = Path(__file__).resolve().parents[3]
    vectors = json.loads((repo_root / "shared" / "test-vectors" / "chemistry.json").read_text())
    tol = float(vectors["tolerance"])

    for vec in vectors["f_nh3_vectors"]:
        pka = calculate_pka(vec["temp_c"])
        f_nh3 = calculate_f_nh3(vec["temp_c"], vec["ph"])
        assert abs(pka - vec["expected_pka"]) <= tol
        assert abs(f_nh3 - vec["expected_f_nh3"]) <= tol

    for vec in vectors["tan_vectors"]:
        assert calculate_daily_tan_kg(vec["feed_grams"], vec["protein_pct"]) == pytest.approx(
            vec["expected_daily_tan_kg"], abs=1e-10
        )
        assert calculate_delta_tan_mg_l(
            vec["feed_grams"], vec["protein_pct"], vec["tank_volume_l"]
        ) == pytest.approx(vec["expected_delta_tan_mg_l"], abs=1e-10)

    for vec in vectors["retention_vectors"]:
        if vec["expected_retention"] is None:
            assert vec["delta_tan_24h_mg_l"] == 0
        else:
            ret = get_fallback_tan_retention(vec["do_mg_l"])
            tan_est = vec["delta_tan_24h_mg_l"] * ret
            f_nh3 = calculate_f_nh3(vec["temp_c"], vec["ph"])
            nh3_est = calculate_nh3_mg_l(tan_est, f_nh3)
            assert ret == pytest.approx(vec["expected_retention"], abs=1e-6)
            assert tan_est == pytest.approx(vec["expected_tan_est_mg_l"], abs=1e-6)
            assert nh3_est == pytest.approx(vec["expected_nh3_est_mg_l"], abs=1e-6)


def test_health_and_model_info_no_secrets():
    app = create_app()
    client = TestClient(app)

    r1 = client.get("/api/v1/health")
    assert r1.status_code == 200
    assert r1.json() == {"status": "ok", "version": "0.1.0", "model_loaded": True}

    r2 = client.get("/api/v1/model-info")
    assert r2.status_code == 200
    body = r2.json()
    assert body["model_loaded"] is True
    assert body["status"] == "not validated on a real tank"
    assert body["model_version"] == "rf-v1"


def test_auth_failures_on_predict_and_tick():
    app = create_app()
    client = TestClient(app)

    # Missing Bearer token on /predict
    r_pred = client.post(
        "/api/v1/predict",
        json={"node_id": "sim_tank", "species": "tilapia", "sensors": {"temp_c": 28.0}},
    )
    assert r_pred.status_code == 401
    assert r_pred.json()["error"]["code"] == "UNAUTHORIZED"

    # Missing / wrong X-Tick-Secret on /internal/tick
    r_tick_missing = client.post("/api/v1/internal/tick")
    assert r_tick_missing.status_code == 401

    r_tick_wrong = client.post("/api/v1/internal/tick", headers={"X-Tick-Secret": "wrong"})
    assert r_tick_wrong.status_code == 401


def test_bad_payload_returns_structured_validation_error(monkeypatch: pytest.MonkeyPatch):
    app = create_app()
    from firebase_admin import auth as fb_auth

    monkeypatch.setattr(fb_auth, "verify_id_token", lambda _tok: {"uid": "u1", "role": "viewer"})
    client = TestClient(app)

    # Invalid tank_volume_L <= 0
    r = client.post(
        "/api/v1/predict",
        headers={"Authorization": "Bearer valid-tok"},
        json={
            "node_id": "sim_tank",
            "species": "tilapia",
            "sensors": {"temp_c": 28.0},
            "tank_volume_L": -10,
        },
    )
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "VALIDATION_ERROR"


def test_double_tick_in_same_5min_interval_is_idempotent():
    now_ms = 1_766_752_200_000
    repo = FakeRepo(
        nodes={
            "sim_tank": {
                "meta": {"tank_volume_l": 500, "active_species": "tilapia"},
                "status": {"last_heartbeat_ms": now_ms - 2000},
                "live_sensors": {
                    "temp_c": 28.4,
                    "do_mg_l": 6.0,
                    "ph": 7.4,
                    "tds_ppm": 320,
                    "do_smoothed": 6.0,
                    "ph_smoothed": 7.4,
                    "updated_at_ms": now_ms - 2000,
                    "source": "simulated",
                },
                "events": {
                    "ev-1": {
                        "timestamp": now_ms - 5000,
                        "relay": "air_pump",
                        "prev_state": 0,
                        "new_state": 1,
                        "source": "AUTO_RULE",
                        "reason_code": "AIR_LOW_DO_ON",
                        "reason": "Low DO",
                        "cooldown_overridden": False,
                    }
                },
            }
        }
    )

    s1 = run_tick(repo, now_ms, model_version="physics-v1")
    assert len(s1) == 1
    assert s1[0].events_migrated == 1
    assert s1[0].telemetry_appended is True
    assert s1[0].ml_updated is True
    assert "ev-1" in repo.audit_docs["sim_tank"]

    # Second tick in the exact same 5-min bucket -> must NOT duplicate telemetry point
    s2 = run_tick(repo, now_ms + 60_000, model_version="physics-v1")
    assert s2[0].events_migrated == 0
    assert s2[0].telemetry_appended is False
    assert s2[0].telemetry_skipped_reason == "already_logged_bucket"
    day_points = list(repo.telemetry_days["sim_tank"].values())[0]
    assert len(day_points) == 1


def test_stale_device_skips_telemetry_and_ml():
    now_ms = 1_766_752_200_000
    repo = FakeRepo(
        nodes={
            "tank_1": {
                "status": {"last_heartbeat_ms": now_ms - 120_000},
                "live_sensors": {"temp_c": 28.0, "updated_at_ms": now_ms - 120_000, "source": "real"},
            }
        }
    )

    summaries = run_tick(repo, now_ms)
    assert summaries[0].telemetry_appended is False
    assert summaries[0].ml_updated is False
    assert summaries[0].telemetry_skipped_reason == "stale_device"
    assert "tank_1" not in repo.ml_writes


def test_firebase_outage_returns_503_structured_error():
    app = create_app()
    failing_repo = FakeRepo(nodes={}, raise_on_list=True)
    app.dependency_overrides[get_repo] = lambda: failing_repo
    client = TestClient(app)

    r = client.post("/api/v1/internal/tick", headers={"X-Tick-Secret": "super-secret-tick-token"})
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "FIREBASE_OPERATION_FAILED"
