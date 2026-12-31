"""
Job 2: Short-Term Risk Forecasting (1-3 Hours Ahead).
Weighted linear slope over 60 min of valid points with explicit post-feed & night penalties.
"""

from dataclasses import dataclass
from typing import Optional, Sequence


@dataclass
class ForecastResult:
    do_forecast_1h: Optional[float]
    do_forecast_3h: Optional[float]
    temp_forecast_1h: Optional[float]
    forecast_alert: bool
    forecast_message: str
    ml_air_pump: int
    ml_heater: int
    insufficient_data: bool


def _clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def _weighted_slope_per_hour(points: Sequence[tuple[int, float]]) -> float:
    """Weighted linear regression slope (units per hour), giving higher weight to recent points."""
    t0 = points[0][0]
    xs = [(t - t0) / 3_600_000.0 for t, _ in points]
    ys = [y for _, y in points]
    n = len(points)
    ws = [float(i + 1) for i in range(n)]  # linearly increasing recency weights

    w_sum = sum(ws)
    x_bar = sum(w * x for w, x in zip(ws, xs)) / w_sum
    y_bar = sum(w * y for w, y in zip(ws, ys)) / w_sum

    num = sum(w * (x - x_bar) * (y - y_bar) for w, x, y in zip(ws, xs, ys))
    den = sum(w * (x - x_bar) ** 2 for w, x in zip(ws, xs))
    if den <= 1e-9:
        return 0.0
    return num / den


def compute_forecast(
    do_now: Optional[float],
    temp_now: Optional[float],
    do_history: Sequence[tuple[int, float]],
    temp_history: Sequence[tuple[int, float]],
    do_min: float,
    temp_min: float,
    hours_since_feed: Optional[float] = None,
    delta_tan_24h_mg_l: float = 0.0,
    local_hour: int = 12,
    relay_changed_in_window: bool = False,
    anomaly_flag: bool = False,
) -> ForecastResult:
    if anomaly_flag or do_now is None:
        return ForecastResult(None, None, None, False, "", 0, 0, True)

    # Check >= 30 min (1,800,000 ms) of valid data and no relay distortion
    if relay_changed_in_window or len(do_history) < 3:
        return ForecastResult(
            None,
            None,
            None,
            False,
            "insufficient data",
            0,
            0,
            True,
        )

    span_ms = do_history[-1][0] - do_history[0][0]
    if span_ms < 1_800_000:
        return ForecastResult(
            None,
            None,
            None,
            False,
            "insufficient data",
            0,
            0,
            True,
        )

    slope_do = _weighted_slope_per_hour(do_history)

    # Explicit named assumptions for post-feed and nighttime respiration penalties
    post_feed_penalty = 0.0
    if hours_since_feed is not None and 0.0 < hours_since_feed <= 3.0 and delta_tan_24h_mg_l > 0:
        post_feed_penalty = -min(0.4, 0.15 * delta_tan_24h_mg_l)

    night_penalty = -0.10 if (local_hour >= 22 or local_hour <= 5) else 0.0
    effective_slope_do = slope_do + post_feed_penalty + night_penalty

    h1 = round(_clamp(do_now + 1.0 * effective_slope_do, 0.0, 14.0), 3)
    h3 = round(_clamp(do_now + 2.5 * effective_slope_do, 0.0, 14.0), 3)

    temp_h1: Optional[float] = None
    ml_heater = 0
    if temp_now is not None and len(temp_history) >= 3 and (temp_history[-1][0] - temp_history[0][0]) >= 1_800_000:
        slope_t = _weighted_slope_per_hour(temp_history)
        temp_h1 = round(_clamp(temp_now + 1.0 * slope_t, 0.0, 55.0), 2)
        if temp_h1 < temp_min:
            ml_heater = 1

    alert = (h1 < do_min) or (h3 < (do_min - 0.3))
    ml_air = 1 if alert else 0
    msg = ""
    if alert:
        msg = (
            f"DO trending {effective_slope_do:+.2f} mg/L/hr; projected {h1:.2f} mg/L in 1h "
            f"and {h3:.2f} mg/L in 3h (threshold {do_min:.1f} mg/L). Pre-emptive aeration requested."
        )

    return ForecastResult(
        do_forecast_1h=h1,
        do_forecast_3h=h3,
        temp_forecast_1h=temp_h1,
        forecast_alert=alert,
        forecast_message=msg,
        ml_air_pump=ml_air,
        ml_heater=ml_heater,
        insufficient_data=False,
    )
