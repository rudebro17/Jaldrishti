"""
Alert generation, 10-minute deduplication, and severity escalation.
Per CONTRACT Section 5 & SPEC Section 9.7.
"""

from typing import Any, Callable, Optional
from .notifier import dispatch_alert_notifications
from .physics import is_valid_do_mg_l, is_valid_ph, is_valid_tds_ppm, is_valid_temp_c
from .schemas import MlLatest

DEDUP_WINDOW_MS = 600_000  # 10 minutes
OFFLINE_THRESHOLD_MS = 60_000

SEVERITY_RANK = {
    "probe_fault": 1,
    "caution": 1,
    "danger": 2,
    "critical": 3,
}

AMMONIA_ACTION_INSTRUCTION = (
    "Stop feeding immediately and perform a 25–30% dechlorinated water change; "
    "an air pump alone does not remove ammonia."
)


def should_emit_alert(
    node_id: str,
    parameter: str,
    severity: str,
    recent_alerts: list[dict[str, Any]],
    now_ms: int,
) -> bool:
    """
    Dedup 10 minutes per node + parameter + severity.
    Escalation (strictly higher severity than the most recent alert in window) bypasses dedup.
    Acknowledging does NOT silence a continuing critical condition.
    """
    base_key = f"{node_id}:{parameter}"
    same_param_recent = [
        a
        for a in recent_alerts
        if str(a.get("dedup_key", "")).startswith(base_key)
        and (now_ms - int(a.get("timestamp", 0))) < DEDUP_WINDOW_MS
    ]
    if not same_param_recent:
        return True

    max_prev_rank = max(SEVERITY_RANK.get(str(a.get("severity", "caution")), 0) for a in same_param_recent)
    new_rank = SEVERITY_RANK.get(severity, 0)
    return new_rank > max_prev_rank


def build_candidate_alerts(
    node_id: str,
    node_data: dict[str, Any],
    ml_latest: Optional[MlLatest],
    now_ms: int,
    is_stale: bool,
) -> list[dict[str, Any]]:
    alerts: list[dict[str, Any]] = []
    status = node_data.get("status") or {}
    hb_ms = status.get("last_heartbeat_ms")

    # 1. Device offline alert (evaluated even when data is stale!)
    if isinstance(hb_ms, (int, float)) and (now_ms - int(hb_ms)) > OFFLINE_THRESHOLD_MS:
        age_s = int((now_ms - int(hb_ms)) / 1000)
        alerts.append(
            {
                "timestamp": now_ms,
                "severity": "danger",
                "parameter": "device_offline",
                "current_value": float(age_s),
                "ideal_range": "< 60 s heartbeat",
                "deviation_text": f"Offline for {age_s} s",
                "message": f"Node {node_id} offline ({age_s} s since heartbeat). Local failsafe expected.",
                "dedup_key": f"{node_id}:device_offline:danger",
            }
        )

    # Ignore stale sensor/ML data for all other alerts
    if is_stale:
        return alerts

    live = node_data.get("live_sensors") or {}
    active_cfg = node_data.get("active_config") or {}
    th = active_cfg.get("thresholds") or {}
    relay_state = node_data.get("relay_state") or {}

    temp_min = float(th.get("temp_min", 25.0))
    temp_max = float(th.get("temp_max", 30.0))
    do_min = float(th.get("do_min", 4.5))
    do_crit = float(th.get("do_crit", 2.0))
    ph_min = float(th.get("ph_min", 6.5))
    ph_max = float(th.get("ph_max", 8.5))
    tds_max = float(th.get("tds_max", 800.0))

    temp = live.get("temp_smoothed") if live.get("temp_smoothed") is not None else live.get("temp_c")
    do = live.get("do_smoothed") if live.get("do_smoothed") is not None else live.get("do_mg_l")
    ph = live.get("ph_smoothed") if live.get("ph_smoothed") is not None else live.get("ph")
    tds = live.get("tds_ppm")

    # 2. DO deviation
    if is_valid_do_mg_l(do):
        if do <= do_crit:
            alerts.append(
                {
                    "timestamp": now_ms,
                    "severity": "critical",
                    "parameter": "do_mg_l",
                    "current_value": float(do),
                    "ideal_range": f">= {do_min} mg/L",
                    "deviation_text": f"Critical DO ({do:.2f} <= {do_crit} mg/L)",
                    "message": f"CRITICAL low DO on {node_id}: {do:.2f} mg/L. Air pump forced ON immediately.",
                    "dedup_key": f"{node_id}:do_mg_l:critical",
                }
            )
        elif do < do_min:
            alerts.append(
                {
                    "timestamp": now_ms,
                    "severity": "danger",
                    "parameter": "do_mg_l",
                    "current_value": float(do),
                    "ideal_range": f">= {do_min} mg/L",
                    "deviation_text": f"{do - do_min:.2f} mg/L below min",
                    "message": f"Low DO on {node_id}: {do:.2f} mg/L (min {do_min} mg/L). Air pump activated.",
                    "dedup_key": f"{node_id}:do_mg_l:danger",
                }
            )

    # 3. Temp deviation
    if is_valid_temp_c(temp):
        if temp >= temp_max + 1.0 or temp < temp_min - 1.0:
            alerts.append(
                {
                    "timestamp": now_ms,
                    "severity": "danger",
                    "parameter": "temp_c",
                    "current_value": float(temp),
                    "ideal_range": f"{temp_min}–{temp_max} °C",
                    "deviation_text": f"{temp:.1f} °C outside ideal",
                    "message": f"Temperature danger on {node_id}: {temp:.1f} °C (ideal {temp_min}–{temp_max} °C).",
                    "dedup_key": f"{node_id}:temp_c:danger",
                }
            )
        elif temp < temp_min or temp > temp_max:
            alerts.append(
                {
                    "timestamp": now_ms,
                    "severity": "caution",
                    "parameter": "temp_c",
                    "current_value": float(temp),
                    "ideal_range": f"{temp_min}–{temp_max} °C",
                    "deviation_text": f"{temp:.1f} °C outside ideal",
                    "message": f"Temperature caution on {node_id}: {temp:.1f} °C.",
                    "dedup_key": f"{node_id}:temp_c:caution",
                }
            )

    # 4. pH deviation
    if is_valid_ph(ph) and (ph < ph_min or ph > ph_max):
        diff = abs(ph - ph_min) if ph < ph_min else abs(ph - ph_max)
        sev = "danger" if diff > 0.4 else "caution"
        alerts.append(
            {
                "timestamp": now_ms,
                "severity": sev,
                "parameter": "ph",
                "current_value": float(ph),
                "ideal_range": f"{ph_min}–{ph_max}",
                "deviation_text": f"pH {ph:.2f} outside ideal",
                "message": f"pH {sev} on {node_id}: {ph:.2f} (ideal {ph_min}–{ph_max}). Check buffering.",
                "dedup_key": f"{node_id}:ph:{sev}",
            }
        )

    # 5. TDS deviation
    if is_valid_tds_ppm(tds) and tds > tds_max:
        sev = "danger" if tds > tds_max * 1.2 else "caution"
        alerts.append(
            {
                "timestamp": now_ms,
                "severity": sev,
                "parameter": "tds_ppm",
                "current_value": float(tds),
                "ideal_range": f"<= {tds_max} ppm",
                "deviation_text": f"{int(tds)} ppm (> {int(tds_max)} max)",
                "message": f"High TDS on {node_id}: {int(tds)} ppm. Consider partial water exchange.",
                "dedup_key": f"{node_id}:tds_ppm:{sev}",
            }
        )

    # 6. Ammonia (NH3) risk — must instruct feed stop + 25-30% dechlorinated water change
    if ml_latest is not None and ml_latest.nh3_mg_l is not None:
        if ml_latest.risk_level in ("caution", "danger", "lethal"):
            sev = "critical" if ml_latest.risk_level == "lethal" else ml_latest.risk_level
            alerts.append(
                {
                    "timestamp": now_ms,
                    "severity": sev,
                    "parameter": "nh3_mg_l",
                    "current_value": float(ml_latest.nh3_mg_l),
                    "ideal_range": "< 0.02 mg/L as N",
                    "deviation_text": f"NH3 {ml_latest.nh3_mg_l:.4f} mg/L ({ml_latest.risk_level})",
                    "message": (
                        f"Ammonia {ml_latest.risk_level.upper()} on {node_id} "
                        f"({ml_latest.nh3_mg_l:.4f} mg/L as N). {AMMONIA_ACTION_INSTRUCTION}"
                    ),
                    "dedup_key": f"{node_id}:nh3_mg_l:{sev}",
                }
            )

    # 7. Forecast alert
    if ml_latest is not None and ml_latest.forecast_alert:
        alerts.append(
            {
                "timestamp": now_ms,
                "severity": "danger",
                "parameter": "do_forecast",
                "current_value": ml_latest.do_forecast_1h,
                "ideal_range": f">= {do_min} mg/L",
                "deviation_text": "1–3h DO forecast below min",
                "message": ml_latest.forecast_message or f"Early DO drop warning on {node_id}.",
                "dedup_key": f"{node_id}:do_forecast:danger",
            }
        )

    # 8. Probe fault
    if ml_latest is not None and ml_latest.anomaly_flag:
        alerts.append(
            {
                "timestamp": now_ms,
                "severity": "probe_fault",
                "parameter": f"probe_{ml_latest.anomaly_sensor or 'sensor'}",
                "current_value": None,
                "ideal_range": "Valid probe signal",
                "deviation_text": ml_latest.anomaly_reason,
                "message": f"Probe fault on {node_id} ({ml_latest.anomaly_sensor}): {ml_latest.anomaly_reason}",
                "dedup_key": f"{node_id}:probe_{ml_latest.anomaly_sensor or 'sensor'}:probe_fault",
            }
        )

    # 9. Heater guard
    heater_reason = (relay_state.get("reason") or {}).get("heater") or {}
    if heater_reason.get("code") == "HEATER_GUARD_OFF":
        alerts.append(
            {
                "timestamp": now_ms,
                "severity": "danger",
                "parameter": "heater_guard",
                "current_value": float(temp) if is_valid_temp_c(temp) else None,
                "ideal_range": ">= 0.3 °C rise in 1800 s",
                "deviation_text": "Heater guard tripped",
                "message": f"Heater guard tripped on {node_id}: < 0.3 °C rise after 1800 s; heater forced OFF.",
                "dedup_key": f"{node_id}:heater_guard:danger",
            }
        )

    return alerts


def process_node_alerts(
    node_id: str,
    node_data: dict[str, Any],
    ml_latest: Optional[MlLatest],
    recent_alerts: list[dict[str, Any]],
    create_alert_fn: Callable[[str, dict[str, Any]], None],
    now_ms: int,
    is_stale: bool,
    notify_fn: Callable[[str], list[str]] = dispatch_alert_notifications,
) -> int:
    candidates = build_candidate_alerts(node_id, node_data, ml_latest, now_ms, is_stale)
    created_count = 0
    working_recent = list(recent_alerts)

    for cand in candidates:
        if not should_emit_alert(node_id, cand["parameter"], cand["severity"], working_recent, now_ms):
            continue

        channels_sent = notify_fn(cand["message"])
        doc = {
            **cand,
            "channels_sent": channels_sent,
            "acknowledged": False,
            "acknowledged_at": None,
        }
        create_alert_fn(node_id, doc)
        working_recent.append(doc)
        created_count += 1

    return created_count
