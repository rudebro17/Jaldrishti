import logging
from datetime import datetime, timezone
from typing import Any, Callable, Optional, Protocol
from .alerts import DEDUP_WINDOW_MS, process_node_alerts
from .inference import run_ml_inference
from .model_loader import LoadedModelBundle
from .notifier import dispatch_alert_notifications
from .physics import compute_physics_baseline
from .schemas import PredictRequest, PredictSensors, PredictThresholds, TelemetryPoint, TickNodeSummary

logger = logging.getLogger("jaldrishti.worker")

STALE_THRESHOLD_MS = 90_000
FIVE_MIN_MS = 300_000


class RepoProtocol(Protocol):
    def list_node_ids(self) -> list[str]: ...
    def get_node_rtdb(self, node_id: str) -> dict[str, Any]: ...
    def write_ml_latest(self, node_id: str, ml_payload: dict[str, Any]) -> None: ...
    def migrate_event_to_audit(self, node_id: str, event_id: str, audit_doc: dict[str, Any]) -> None: ...
    def append_telemetry_point_tx(self, node_id: str, day_key: str, point: dict[str, Any]) -> bool: ...
    def get_recent_feed_24h(self, node_id: str, since_ms: int) -> tuple[float, float]: ...
    def get_recent_alerts(self, node_id: str, since_ms: int) -> list[dict[str, Any]]: ...
    def create_alert(self, node_id: str, alert_doc: dict[str, Any]) -> None: ...
    def get_recent_audit_entries(self, node_id: str, limit_n: int = 3) -> list[dict[str, Any]]: ...
    def get_latest_feed_timestamp_ms(self, node_id: str) -> Optional[int]: ...
    def get_telemetry_day_points(self, node_id: str, day_key: str) -> list[dict[str, Any]]: ...


def utc_day_key(epoch_ms: int) -> str:
    return datetime.fromtimestamp(epoch_ms / 1000.0, tz=timezone.utc).strftime("%Y-%m-%d")


def _normalize_event_to_audit(ev: dict[str, Any], fallback_ts: int) -> dict[str, Any]:
    if ev.get("type") == "FAILSAFE_RECOVERY":
        return {
            "timestamp": int(ev.get("timestamp", fallback_ts)),
            "relay": "air_pump",
            "prev_state": 0,
            "new_state": int(ev.get("relays", {}).get("air_pump", 1)),
            "source": "FAILSAFE",
            "reason_code": "FAILSAFE_RECOVERY",
            "reason": "Device recovered from offline local failsafe",
            "cooldown_overridden": False,
            "sensor_snapshot": ev.get("sensor_snapshot", {}),
        }
    return {
        "timestamp": int(ev.get("timestamp", fallback_ts)),
        "relay": ev.get("relay", "air_pump"),
        "prev_state": int(ev.get("prev_state", 0)),
        "new_state": int(ev.get("new_state", 0)),
        "source": ev.get("source", "AUTO_RULE"),
        "reason_code": ev.get("reason_code", "UNKNOWN"),
        "reason": ev.get("reason", ""),
        "cooldown_overridden": bool(ev.get("cooldown_overridden", False)),
        "sensor_snapshot": ev.get("sensor_snapshot", {}),
    }


def run_tick(
    repo: RepoProtocol,
    now_ms: int,
    model_version: str = "physics-v1",
    bundle: Optional[LoadedModelBundle] = None,
    notify_fn: Callable[[str], list[str]] = dispatch_alert_notifications,
) -> list[TickNodeSummary]:
    summaries: list[TickNodeSummary] = []
    node_ids = repo.list_node_ids()

    for node_id in node_ids:
        summary = TickNodeSummary(node_id=node_id)
        node_data = repo.get_node_rtdb(node_id)
        if not node_data:
            summary.telemetry_skipped_reason = "empty_node"
            summaries.append(summary)
            continue

        # 1. Migrate RTDB events -> Firestore action_audit (same ID, then delete)
        events = node_data.get("events")
        if isinstance(events, dict):
            for event_id, ev_payload in list(events.items()):
                if isinstance(ev_payload, dict):
                    audit_doc = _normalize_event_to_audit(ev_payload, now_ms)
                    repo.migrate_event_to_audit(node_id, str(event_id), audit_doc)
                    summary.events_migrated += 1

        # 2. Check device & sensor freshness (never repeat stale values)
        status = node_data.get("status") or {}
        live = node_data.get("live_sensors") or {}
        meta = node_data.get("meta") or {}
        active_cfg = node_data.get("active_config") or {}

        hb_ms = status.get("last_heartbeat_ms")
        sensor_ms = live.get("updated_at_ms")
        missing_telemetry = not isinstance(hb_ms, (int, float)) or not isinstance(sensor_ms, (int, float))
        is_stale = missing_telemetry or (now_ms - int(hb_ms)) > STALE_THRESHOLD_MS or (now_ms - int(sensor_ms)) > STALE_THRESHOLD_MS

        if is_stale:
            summary.telemetry_skipped_reason = "missing_telemetry" if missing_telemetry else "stale_device"
            recent_alerts = repo.get_recent_alerts(node_id, now_ms - DEDUP_WINDOW_MS)
            summary.alerts_created = process_node_alerts(
                node_id,
                node_data,
                None,
                recent_alerts,
                repo.create_alert,
                now_ms,
                is_stale=True,
                notify_fn=notify_fn,
            )
            summaries.append(summary)
            continue

        # 3. Compute physics ml_latest & write to RTDB
        th_raw = active_cfg.get("thresholds") or {}
        thresholds = PredictThresholds(
            temp_min=float(th_raw.get("temp_min", 25.0)),
            do_min=float(th_raw.get("do_min", 4.5)),
            nh3_caution=float(th_raw.get("nh3_caution", 0.02)),
            nh3_max=float(th_raw.get("nh3_max", 0.05)),
            nh3_lethal=float(th_raw.get("nh3_lethal", 0.20)),
        )
        feed_24h_g, protein_pct = repo.get_recent_feed_24h(node_id, now_ms - 86_400_000)
        tank_vol = float(meta.get("tank_volume_l", 500) or 500)

        req = PredictRequest(
            node_id=node_id,
            species=str(active_cfg.get("species_id") or meta.get("active_species") or "tilapia"),
            thresholds=thresholds,
            sensors=PredictSensors(
                temp_c=live.get("temp_smoothed") if live.get("temp_smoothed") is not None else live.get("temp_c"),
                do_mg_l=live.get("do_smoothed") if live.get("do_smoothed") is not None else live.get("do_mg_l"),
                ph=live.get("ph_smoothed") if live.get("ph_smoothed") is not None else live.get("ph"),
                tds_ppm=live.get("tds_ppm"),
            ),
            feed_24h_g=feed_24h_g,
            protein_pct=protein_pct,
            tank_volume_L=tank_vol if tank_vol > 0 else 500.0,
        )

        if bundle is not None:
            ml_latest = run_ml_inference(req, now_ms, bundle)
        else:
            ml_latest = compute_physics_baseline(req, now_ms, model_version=model_version)
        repo.write_ml_latest(node_id, ml_latest.model_dump())
        summary.ml_updated = True

        # 4. Append 5-minute point to Firestore telemetry_days/{YYYY-MM-DD} in a transaction
        bucket_t_ms = (int(sensor_ms) // FIVE_MIN_MS) * FIVE_MIN_MS
        day_key = utc_day_key(bucket_t_ms)
        source = "simulated" if live.get("source") == "simulated" else "real"
        point = TelemetryPoint(
            t_ms=bucket_t_ms,
            temp_c=live.get("temp_c"),
            do_mg_l=live.get("do_mg_l"),
            do_smoothed=live.get("do_smoothed"),
            ph=live.get("ph"),
            ph_smoothed=live.get("ph_smoothed"),
            tds_ppm=live.get("tds_ppm"),
            nh3_mg_l=ml_latest.nh3_mg_l,
            risk_level=ml_latest.risk_level,
            source=source,
        ).model_dump()

        appended = repo.append_telemetry_point_tx(node_id, day_key, point)
        summary.telemetry_appended = appended
        if not appended:
            summary.telemetry_skipped_reason = "already_logged_bucket"

        recent_alerts = repo.get_recent_alerts(node_id, now_ms - DEDUP_WINDOW_MS)
        summary.alerts_created = process_node_alerts(
            node_id,
            node_data,
            ml_latest,
            recent_alerts,
            repo.create_alert,
            now_ms,
            is_stale=False,
            notify_fn=notify_fn,
        )

        summaries.append(summary)
        logger.info(
            "tick node=%s events=%d appended=%s reason=%s",
            node_id,
            summary.events_migrated,
            summary.telemetry_appended,
            summary.telemetry_skipped_reason,
        )

    return summaries
