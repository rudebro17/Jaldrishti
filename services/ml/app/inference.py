import numpy as np
from .anomaly import detect_sensor_anomaly
from .forecaster import compute_forecast
from .model_loader import LoadedModelBundle
from .physics import (
    calculate_delta_tan_mg_l,
    calculate_f_nh3,
    calculate_nh3_mg_l,
    classify_nh3_risk,
    compute_physics_baseline,
    is_valid_do_mg_l,
    is_valid_ph,
    is_valid_tds_ppm,
    is_valid_temp_c,
)
from .schemas import MlActions, MlLatest, PredictRequest, PredictSensors


def run_ml_inference(
    req: PredictRequest,
    now_ms: int,
    bundle: LoadedModelBundle,
) -> MlLatest:
    # 1. Anomaly check ALWAYS runs first
    prev = (
        PredictSensors(
            temp_c=req.prev_sensors.temp_c,
            do_mg_l=req.prev_sensors.do_mg_l,
            ph=req.prev_sensors.ph,
            tds_ppm=req.prev_sensors.tds_ppm,
        )
        if req.prev_sensors is not None
        else None
    )
    dt_sec = req.prev_sensors.dt_sec if req.prev_sensors is not None else None

    anom = detect_sensor_anomaly(
        req.sensors,
        prev_sensors=prev,
        dt_sec=dt_sec,
        recent_window=req.recent_window,
    )

    # 2. Physics baseline (always computed for f_NH3 & fallback TAN)
    base = compute_physics_baseline(req, now_ms, model_version=bundle.model_version)

    if anom.anomaly_flag:
        # Suspect DO triggers air_pump ON; suppress other ML actions
        air_action = 1 if anom.anomaly_sensor == "do_mg_l" else 0
        return base.model_copy(
            update={
                "anomaly_flag": True,
                "anomaly_sensor": anom.anomaly_sensor,
                "anomaly_reason": anom.anomaly_reason,
                "ml_actions": MlActions(heater=0, air_pump=air_action),
                "forecast_alert": False,
                "forecast_message": "",
            }
        )

    # 3. Job 1: Hybrid RF TAN prediction if model loaded and inputs valid
    tan_est = base.tan_est_mg_l
    nh3_est = base.nh3_mg_l
    f_nh3 = base.f_nh3
    used_version = "physics-v1"

    if (
        bundle.model_loaded
        and bundle.model is not None
        and is_valid_temp_c(req.sensors.temp_c)
        and is_valid_do_mg_l(req.sensors.do_mg_l)
        and is_valid_ph(req.sensors.ph)
        and is_valid_tds_ppm(req.sensors.tds_ppm)
    ):
        delta_tan_24h = (
            calculate_delta_tan_mg_l(req.feed_24h_g, req.protein_pct, req.tank_volume_L)
            if req.feed_24h_g > 0
            else 0.0
        )
        if delta_tan_24h > 0:
            hrs = req.hours_since_feed if req.hours_since_feed is not None else 6.0
            feats = np.array(
                [
                    [
                        float(req.sensors.temp_c),
                        float(req.sensors.do_mg_l),
                        float(req.sensors.ph),
                        float(req.sensors.tds_ppm),
                        float(delta_tan_24h),
                        float(hrs),
                        float(req.trends_1h.delta_do),
                    ]
                ]
            )
            tan_est = max(0.0, float(bundle.model.predict(feats)[0]))
            f_nh3 = calculate_f_nh3(float(req.sensors.temp_c), float(req.sensors.ph))
            nh3_est = calculate_nh3_mg_l(tan_est, f_nh3)
            used_version = bundle.model_version
        else:
            # Missing feed logs -> unknown, never 0
            tan_est = None
            nh3_est = None
            used_version = bundle.model_version

    risk = classify_nh3_risk(
        nh3_est,
        nh3_caution=req.thresholds.nh3_caution,
        nh3_max=req.thresholds.nh3_max,
        nh3_lethal=req.thresholds.nh3_lethal,
    )

    # 4. Job 2: Short-term DO & Temp forecast
    delta_tan_for_fc = (
        calculate_delta_tan_mg_l(req.feed_24h_g, req.protein_pct, req.tank_volume_L)
        if req.feed_24h_g > 0
        else 0.0
    )
    fc = compute_forecast(
        do_now=req.sensors.do_mg_l if is_valid_do_mg_l(req.sensors.do_mg_l) else None,
        temp_now=req.sensors.temp_c if is_valid_temp_c(req.sensors.temp_c) else None,
        do_history=req.do_history,
        temp_history=req.temp_history,
        do_min=req.thresholds.do_min,
        temp_min=req.thresholds.temp_min,
        hours_since_feed=req.hours_since_feed,
        delta_tan_24h_mg_l=delta_tan_for_fc,
        local_hour=req.local_hour,
        relay_changed_in_window=req.relay_changed_in_window,
        anomaly_flag=False,
    )

    return MlLatest(
        computed_at_ms=now_ms,
        valid_until_ms=now_ms + 600_000,
        tan_est_mg_l=tan_est,
        f_nh3=f_nh3,
        nh3_mg_l=nh3_est,
        risk_level=risk,
        do_forecast_1h=fc.do_forecast_1h,
        do_forecast_3h=fc.do_forecast_3h,
        temp_forecast_1h=fc.temp_forecast_1h,
        forecast_alert=fc.forecast_alert,
        forecast_message=fc.forecast_message,
        anomaly_flag=False,
        anomaly_sensor=None,
        anomaly_reason="",
        ml_actions=MlActions(heater=fc.ml_heater, air_pump=fc.ml_air_pump),  # type: ignore[arg-type]
        model_version=used_version,
    )
