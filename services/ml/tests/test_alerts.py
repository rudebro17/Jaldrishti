from typing import Any
import httpx
import pytest

from app.alerts import process_node_alerts, should_emit_alert
from app.config import get_settings
from app.notifier import dispatch_alert_notifications, send_telegram_message
from app.schemas import MlLatest
from app.worker import run_tick
from tests.test_service import FakeRepo


@pytest.fixture(autouse=True)
def _clean_settings(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "bot-token")
    monkeypatch.setenv("TELEGRAM_CHAT_ID", "123456")
    monkeypatch.setenv("WHATSAPP_WEBHOOK_URL", "")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def test_dedup_10min_and_escalation_bypass():
    now = 2_000_000
    recent = [
        {
            "timestamp": now - 120_000,  # 2 min ago
            "severity": "danger",
            "parameter": "do_mg_l",
            "dedup_key": "sim_tank:do_mg_l:danger",
            "acknowledged": True,  # acknowledging does NOT silence escalation
        }
    ]
    # Same severity within 10 min -> suppressed
    assert should_emit_alert("sim_tank", "do_mg_l", "danger", recent, now) is False
    # Lower severity -> suppressed
    assert should_emit_alert("sim_tank", "do_mg_l", "caution", recent, now) is False
    # Escalation to critical -> bypasses dedup!
    assert should_emit_alert("sim_tank", "do_mg_l", "critical", recent, now) is True


def test_lethal_nh3_instructs_water_change_and_stop_feed():
    created: list[dict[str, Any]] = []
    ml = MlLatest(
        computed_at_ms=2_000_000,
        valid_until_ms=2_600_000,
        tan_est_mg_l=2.0,
        f_nh3=0.15,
        nh3_mg_l=0.30,
        risk_level="lethal",
        model_version="rf-v1",
    )
    node_data = {
        "status": {"last_heartbeat_ms": 1_998_000},
        "live_sensors": {"temp_c": 28.0, "do_mg_l": 6.0, "ph": 8.0, "tds_ppm": 320},
        "active_config": {"thresholds": {}},
    }

    count = process_node_alerts(
        "sim_tank",
        node_data,
        ml,
        [],
        lambda _nid, doc: created.append(doc),
        2_000_000,
        is_stale=False,
        notify_fn=lambda _msg: ["telegram"],
    )
    assert count == 1
    assert created[0]["severity"] == "critical"
    assert "25–30% dechlorinated water change" in created[0]["message"]
    assert "air pump alone does not remove ammonia" in created[0]["message"]


def test_telegram_success_and_failure_recorded_truthfully(monkeypatch: pytest.MonkeyPatch):
    class OkResp:
        status_code = 200
        def json(self):
            return {"ok": True}

    monkeypatch.setattr(httpx, "post", lambda *a, **kw: OkResp())
    assert send_telegram_message("Alert!") is True
    assert dispatch_alert_notifications("Alert!") == ["telegram"]

    def fail_post(*a, **kw):
        raise httpx.ConnectError("timeout")

    monkeypatch.setattr(httpx, "post", fail_post)
    assert send_telegram_message("Alert!") is False
    assert dispatch_alert_notifications("Alert!") == ["telegram_failed"]


def test_repeated_tick_dedups_crash_and_stale_only_emits_offline():
    now_ms = 2_000_000
    repo = FakeRepo(
        nodes={
            "sim_tank": {
                "meta": {"tank_volume_l": 500, "active_species": "tilapia"},
                "status": {"last_heartbeat_ms": now_ms - 2000},
                "live_sensors": {
                    "temp_c": 28.0,
                    "do_mg_l": 1.8,
                    "ph": 7.2,
                    "tds_ppm": 320,
                    "do_smoothed": 1.8,
                    "updated_at_ms": now_ms - 2000,
                    "source": "simulated",
                },
            },
            "tank_stale": {
                "status": {"last_heartbeat_ms": now_ms - 120_000},
                "live_sensors": {
                    "temp_c": 28.0,
                    "do_mg_l": 1.0,  # stale sensor value must be ignored
                    "updated_at_ms": now_ms - 120_000,
                    "source": "real",
                },
            },
        }
    )

    s1 = run_tick(repo, now_ms, notify_fn=lambda _m: ["telegram"])
    assert s1[0].node_id == "sim_tank" and s1[0].alerts_created == 1
    assert s1[1].node_id == "tank_stale" and s1[1].alerts_created == 1
    assert repo.alerts["tank_stale"][0]["parameter"] == "device_offline"

    # Repeated tick 30 s later -> deduped (0 new alerts; sim_tank still online at 32 s)
    s2 = run_tick(repo, now_ms + 30_000, notify_fn=lambda _m: ["telegram"])
    assert s2[0].alerts_created == 0
    assert s2[1].alerts_created == 0
