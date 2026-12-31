"""
Job 3: Sensor Fault & Anomaly Detection (runs BEFORE Job 1 & Job 2).
Per CONTRACT Section 2 & SPEC Section 8.2.
"""

from dataclasses import dataclass
from typing import Optional, Sequence
from .physics import is_valid_do_mg_l, is_valid_ph, is_valid_tds_ppm, is_valid_temp_c
from .schemas import PredictSensors, SensorAnomalyKey


@dataclass
class AnomalyResult:
    anomaly_flag: bool
    anomaly_sensor: Optional[SensorAnomalyKey]
    anomaly_reason: str


def detect_sensor_anomaly(
    sensors: PredictSensors,
    prev_sensors: Optional[PredictSensors] = None,
    dt_sec: Optional[float] = None,
    recent_window: Optional[Sequence[dict]] = None,
) -> AnomalyResult:
    """
    Checks in order:
    1) Physical validity limits
    2) Impossible rate-of-change jumps per minute (pH > 1.5, Temp > 4.0 C, DO > 3.5 mg/L)
    3) Frozen pH or DO over >= 30 min (1800 s) while temp changes (>= 0.2 C).
       Does NOT flag quantised DO over short windows (< 30 min).
    """
    # 1. Physical validity limits
    if sensors.temp_c is not None and not is_valid_temp_c(sensors.temp_c):
        return AnomalyResult(True, "temp_c", f"Temperature out of valid limits (0..55, !=85): {sensors.temp_c}")
    if sensors.do_mg_l is not None and not is_valid_do_mg_l(sensors.do_mg_l):
        return AnomalyResult(True, "do_mg_l", f"DO out of valid limits (0..18 mg/L): {sensors.do_mg_l}")
    if sensors.ph is not None and not is_valid_ph(sensors.ph):
        return AnomalyResult(True, "ph", f"pH out of valid limits (2..13): {sensors.ph}")
    if sensors.tds_ppm is not None and not is_valid_tds_ppm(sensors.tds_ppm):
        return AnomalyResult(True, "tds_ppm", f"TDS out of valid limits (0..5000 ppm): {sensors.tds_ppm}")

    # 2. Rate-of-change jump check (normalized per minute)
    if prev_sensors is not None and dt_sec is not None and dt_sec > 0:
        dt_min = max(dt_sec / 60.0, 1.0 / 60.0)
        if sensors.ph is not None and prev_sensors.ph is not None:
            if abs(sensors.ph - prev_sensors.ph) / dt_min > 1.5:
                return AnomalyResult(True, "ph", "Impossible pH jump (> 1.5/min)")
        if sensors.temp_c is not None and prev_sensors.temp_c is not None:
            if abs(sensors.temp_c - prev_sensors.temp_c) / dt_min > 4.0:
                return AnomalyResult(True, "temp_c", "Impossible temperature jump (> 4.0 C/min)")
        if sensors.do_mg_l is not None and prev_sensors.do_mg_l is not None:
            if abs(sensors.do_mg_l - prev_sensors.do_mg_l) / dt_min > 3.5:
                return AnomalyResult(True, "do_mg_l", "Impossible DO jump (> 3.5 mg/L/min)")

    # 3. Frozen probe check over >= 30 min (1800 s) while temp changes
    if recent_window and len(recent_window) >= 6:
        times = [p["t_ms"] for p in recent_window if isinstance(p.get("t_ms"), (int, float))]
        if len(times) >= 6 and (max(times) - min(times)) >= 1_800_000:
            temps = [p["temp_c"] for p in recent_window if is_valid_temp_c(p.get("temp_c"))]
            if len(temps) >= 4 and (max(temps) - min(temps)) >= 0.2:
                phs = [p["ph"] for p in recent_window if is_valid_ph(p.get("ph"))]
                if len(phs) >= 6 and (max(phs) - min(phs)) == 0.0:
                    return AnomalyResult(True, "ph", "Frozen pH probe over 30+ min while temperature changed")

                dos = [p["do_mg_l"] for p in recent_window if is_valid_do_mg_l(p.get("do_mg_l"))]
                if len(dos) >= 6 and (max(dos) - min(dos)) == 0.0:
                    return AnomalyResult(True, "do_mg_l", "Frozen DO probe over 30+ min while temperature changed")

    return AnomalyResult(False, None, "")
