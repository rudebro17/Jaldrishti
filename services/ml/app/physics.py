"""
Exact aquaculture chemistry formulas per CONTRACT Section 7.
Mirrors packages/core/src/chemistry.ts and shared/test-vectors/chemistry.json.
"""

import math
from typing import Optional
from .schemas import MlActions, MlLatest, PredictRequest, RiskLevel

TAN_STOICHIOMETRIC_CONSTANT = 0.092


def is_valid_temp_c(value: Optional[float]) -> bool:
    return value is not None and math.isfinite(value) and 0.0 < value < 55.0 and value != 85.0


def is_valid_do_mg_l(value: Optional[float]) -> bool:
    return value is not None and math.isfinite(value) and 0.0 <= value <= 18.0


def is_valid_ph(value: Optional[float]) -> bool:
    return value is not None and math.isfinite(value) and 2.0 <= value <= 13.0


def is_valid_tds_ppm(value: Optional[float]) -> bool:
    return value is not None and math.isfinite(value) and 0.0 <= value <= 5000.0


def calculate_daily_tan_kg(feed_grams: float, protein_pct: float) -> float:
    return (feed_grams / 1000.0) * (protein_pct / 100.0) * TAN_STOICHIOMETRIC_CONSTANT


def calculate_delta_tan_mg_l(feed_grams: float, protein_pct: float, tank_volume_l: float) -> float:
    if tank_volume_l <= 0:
        raise ValueError("tank_volume_l must be positive")
    daily_tan_kg = calculate_daily_tan_kg(feed_grams, protein_pct)
    return (daily_tan_kg * 1e6) / tank_volume_l


def calculate_pka(temp_c: float) -> float:
    return 0.09018 + 2729.92 / (temp_c + 273.15)


def calculate_f_nh3(temp_c: float, ph: float) -> float:
    pka = calculate_pka(temp_c)
    return 1.0 / (1.0 + math.pow(10.0, pka - ph))


def calculate_nh3_mg_l(tan_mg_l: float, f_nh3: float) -> float:
    return tan_mg_l * f_nh3


def get_fallback_tan_retention(do_mg_l: float) -> float:
    if do_mg_l >= 5.0:
        return 0.20
    if do_mg_l >= 3.0:
        return 0.45
    return 0.80


def classify_nh3_risk(
    nh3_mg_l: Optional[float],
    nh3_caution: float = 0.02,
    nh3_max: float = 0.05,
    nh3_lethal: float = 0.20,
) -> RiskLevel:
    if nh3_mg_l is None or not math.isfinite(nh3_mg_l):
        return "unknown"
    if nh3_mg_l >= nh3_lethal:
        return "lethal"
    if nh3_mg_l >= nh3_max:
        return "danger"
    if nh3_mg_l >= nh3_caution:
        return "caution"
    return "safe"


def compute_physics_baseline(
    req: PredictRequest,
    now_ms: int,
    model_version: str = "physics-v1",
) -> MlLatest:
    """Physics-only baseline for POST /predict and /internal/tick."""
    temp = req.sensors.temp_c
    do = req.sensors.do_mg_l
    ph = req.sensors.ph
    tds = req.sensors.tds_ppm

    anomaly_flag = False
    anomaly_sensor = None
    anomaly_reason = ""

    if temp is not None and not is_valid_temp_c(temp):
        anomaly_flag = True
        anomaly_sensor = "temp_c"
        anomaly_reason = f"Temperature out of physical bounds: {temp}"
    elif do is not None and not is_valid_do_mg_l(do):
        anomaly_flag = True
        anomaly_sensor = "do_mg_l"
        anomaly_reason = f"DO out of physical bounds: {do}"
    elif ph is not None and not is_valid_ph(ph):
        anomaly_flag = True
        anomaly_sensor = "ph"
        anomaly_reason = f"pH out of physical bounds: {ph}"
    elif tds is not None and not is_valid_tds_ppm(tds):
        anomaly_flag = True
        anomaly_sensor = "tds_ppm"
        anomaly_reason = f"TDS out of physical bounds: {tds}"

    f_nh3: Optional[float] = None
    tan_est: Optional[float] = None
    nh3_est: Optional[float] = None

    if is_valid_temp_c(temp) and is_valid_ph(ph):
        f_nh3 = calculate_f_nh3(temp, ph)  # type: ignore[arg-type]
        if req.feed_24h_g > 0:
            delta_tan = calculate_delta_tan_mg_l(req.feed_24h_g, req.protein_pct, req.tank_volume_L)
            do_fitted = req.sensors.do_sensor_fitted is not False
            if not do_fitted:
                retention = 0.80
            else:
                retention = get_fallback_tan_retention(do) if is_valid_do_mg_l(do) else 0.45  # type: ignore[arg-type]
            tan_est = delta_tan * retention
            nh3_est = calculate_nh3_mg_l(tan_est, f_nh3)

    risk_level = classify_nh3_risk(
        nh3_est,
        nh3_caution=req.thresholds.nh3_caution,
        nh3_max=req.thresholds.nh3_max,
        nh3_lethal=req.thresholds.nh3_lethal,
    )

    return MlLatest(
        computed_at_ms=now_ms,
        valid_until_ms=now_ms + 600_000,
        tan_est_mg_l=tan_est,
        f_nh3=f_nh3,
        nh3_mg_l=nh3_est,
        risk_level=risk_level,
        do_forecast_1h=None,
        do_forecast_3h=None,
        temp_forecast_1h=None,
        forecast_alert=False,
        forecast_message="",
        anomaly_flag=anomaly_flag,
        anomaly_sensor=anomaly_sensor,
        anomaly_reason=anomaly_reason,
        ml_actions=MlActions(heater=0, air_pump=0),
        model_version=model_version,
    )
