"""
JalDrishti Sahayak — Tank-Specific AI Assistant.
Server-side snapshot assembly, deterministic feed-safety verdict,
3-language emergency replies, prompt injection defense, and number-check guard.
"""

import json
import logging
import re
from pathlib import Path
from typing import Any, Callable, Literal, Optional
import httpx

from .config import get_settings
from .physics import is_valid_do_mg_l, is_valid_ph, is_valid_tds_ppm, is_valid_temp_c
from .schemas import ChatRequest, ChatResponse
from .worker import RepoProtocol, utc_day_key

logger = logging.getLogger("jaldrishti.chat")

PROMPT_PATH = Path(__file__).resolve().parent / "prompts" / "sahayak_system.txt"

FeedVerdict = Literal["safe", "wait", "do not feed", "cannot tell"]

OFF_TOPIC_KEYWORDS = (
    "python",
    "javascript",
    "react",
    "movie",
    "cricket",
    "recipe",
    "politics",
    "election",
    "stock market",
    "crypto",
    "bitcoin",
    "poem",
    "joke",
)

AQUACULTURE_KEYWORDS = (
    "fish",
    "tank",
    "feed",
    "khana",
    "khilana",
    "ammonia",
    "nh3",
    "tan",
    "do",
    "oxygen",
    "ph",
    "temp",
    "tds",
    "pump",
    "heater",
    "filter",
    "light",
    "water",
    "pani",
    "machli",
    "tilapia",
    "rohu",
    "catla",
    "koi",
    "alert",
    "relay",
    "safe",
    "abhi",
    "kyu",
    "kya",
    "kaise",
)


def _detect_language(message: str) -> Literal["hi", "hinglish", "en"]:
    # Devanagari Unicode range
    if re.search(r"[\u0900-\u097F]", message):
        return "hi"
    hinglish_markers = ("kya", "hai", "abhi", "dalna", "kyu", "nahi", "karu", "mein", "paani", "pani", "machli")
    lower = message.lower()
    if any(re.search(rf"\b{w}\b", lower) for w in hinglish_markers):
        return "hinglish"
    return "en"


def _is_off_topic(message: str) -> bool:
    lower = message.lower()
    has_aq = any(re.search(rf"\b{w}\b", lower) for w in AQUACULTURE_KEYWORDS)
    if has_aq:
        return False
    return any(k in lower for k in OFF_TOPIC_KEYWORDS)


def _summarize_24h(points: list[dict[str, Any]]) -> dict[str, Any]:
    temps = [float(p["temp_c"]) for p in points if is_valid_temp_c(p.get("temp_c"))]
    dos = [float(p["do_smoothed"] if p.get("do_smoothed") is not None else p.get("do_mg_l")) for p in points if is_valid_do_mg_l(p.get("do_smoothed") if p.get("do_smoothed") is not None else p.get("do_mg_l"))]
    phs = [float(p["ph"]) for p in points if is_valid_ph(p.get("ph"))]
    return {
        "temp_min_24h": round(min(temps), 2) if temps else "unknown",
        "temp_max_24h": round(max(temps), 2) if temps else "unknown",
        "do_min_24h": round(min(dos), 2) if dos else "unknown",
        "do_max_24h": round(max(dos), 2) if dos else "unknown",
        "ph_min_24h": round(min(phs), 2) if phs else "unknown",
        "ph_max_24h": round(max(phs), 2) if phs else "unknown",
    }


def compute_feed_verdict(
    *,
    temp: Optional[float],
    do: Optional[float],
    ph: Optional[float],
    nh3: Optional[float],
    th: dict[str, Any],
    is_stale: bool,
    is_offline: bool,
    forecast_alert: bool,
    anomaly_flag: bool,
    hours_since_feed: Optional[float],
) -> FeedVerdict:
    if is_stale or is_offline or temp is None or do is None or ph is None:
        return "cannot tell"

    temp_min = float(th.get("temp_min", 25.0))
    temp_max = float(th.get("temp_max", 30.0))
    do_min = float(th.get("do_min", 4.5))
    do_crit = float(th.get("do_crit", 2.0))
    nh3_caution = float(th.get("nh3_caution", 0.02))
    nh3_max = float(th.get("nh3_max", 0.05))
    nh3_lethal = float(th.get("nh3_lethal", 0.20))

    if (
        do <= do_crit
        or do < do_min
        or (nh3 is not None and (nh3 >= nh3_max or nh3 >= nh3_lethal))
        or forecast_alert
        or anomaly_flag
    ):
        return "do not feed"

    if (
        do < do_min + 0.5
        or (nh3 is not None and nh3 >= nh3_caution)
        or temp < temp_min
        or temp > temp_max
        or (hours_since_feed is not None and hours_since_feed < 3.0)
    ):
        return "wait"

    return "safe"


def build_emergency_reply(lang: Literal["hi", "hinglish", "en"], ctx: dict[str, Any]) -> str:
    do_val = ctx["sensors"]["do_mg_l"]
    nh3_val = ctx["ml"]["nh3_mg_l"]
    age_s = ctx["reading_age_s"]
    if lang == "hi":
        return (
            f"आपातकालीन चेतावनी (डेटा आयु {age_s} सेकंड): अभी DO={do_val} mg/L और अनुमानित NH3={nh3_val} mg/L है। "
            "तुरंत खाना देना बंद करें, एयर पंप चालू रखें, और 25–30% डीक्लोरिनेटेड पानी बदलें।"
        )
    if lang == "hinglish":
        return (
            f"EMERGENCY ALERT (reading age {age_s}s): Abhi DO={do_val} mg/L aur estimated NH3={nh3_val} mg/L hai. "
            "Turant feeding band karein, air pump ON rakhein, aur 25–30% dechlorinated water change karein."
        )
    return (
        f"EMERGENCY ALERT (reading age {age_s}s): DO={do_val} mg/L, estimated NH3={nh3_val} mg/L. "
        "Stop feeding immediately, keep aeration ON, and perform a 25–30% dechlorinated water change."
    )


def build_deterministic_summary(lang: Literal["hi", "hinglish", "en"], ctx: dict[str, Any]) -> str:
    s = ctx["sensors"]
    verdict = ctx["feed_verdict"]
    age_s = ctx["reading_age_s"]
    sim_note = " (simulated data)" if ctx["source"] == "simulated" else ""
    stale_note = " [STALE/OFFLINE]" if (ctx["is_stale"] or ctx["is_offline"]) else ""
    nh3_str = f"{ctx['ml']['nh3_mg_l']} mg/L (estimate)" if ctx["ml"]["nh3_mg_l"] != "unknown" else "unknown"

    if lang == "hinglish":
        return (
            f"Node {ctx['node_id']}{sim_note}{stale_note}, reading age {age_s}s: "
            f"Temp={s['temp_c']} °C, DO={s['do_mg_l']} mg/L, pH={s['ph']}, TDS={s['tds_ppm']} ppm, "
            f"NH3={nh3_str}. Feed verdict: {verdict}."
        )
    if lang == "hi":
        return (
            f"नोड {ctx['node_id']}{sim_note}{stale_note} (आयु {age_s}s): "
            f"तापमान={s['temp_c']} °C, DO={s['do_mg_l']} mg/L, pH={s['ph']}, TDS={s['tds_ppm']} ppm, "
            f"NH3={nh3_str}। फीड सलाह: {verdict}।"
        )
    return (
        f"Node {ctx['node_id']}{sim_note}{stale_note} (reading age {age_s}s): "
        f"Temp={s['temp_c']} °C, DO={s['do_mg_l']} mg/L, pH={s['ph']}, TDS={s['tds_ppm']} ppm, "
        f"estimated NH3={nh3_str}. Feed-safety verdict: {verdict}."
    )


def _extract_numbers(text: str) -> set[float]:
    nums: set[float] = set()
    for match in re.findall(r"(?<![a-zA-Z_])-?\d+(?:\.\d+)?", text):
        try:
            nums.add(round(float(match), 4))
        except ValueError:
            pass
    return nums


def verify_reply_numbers(reply: str, ctx: dict[str, Any]) -> bool:
    """
    Returns True if every numeric figure in `reply` is grounded in `ctx`
    (or standard specification constants like 25, 30, 24, 60, 90, 1, 3, 100).
    """
    allowed = _extract_numbers(json.dumps(ctx))
    allowed.update({0.0, 1.0, 3.0, 24.0, 25.0, 30.0, 60.0, 90.0, 100.0})
    found = _extract_numbers(reply)

    for num in found:
        if any(abs(num - a) <= 0.05 for a in allowed):
            continue
        return False
    return True


def build_tank_context(repo: RepoProtocol, node_id: str, now_ms: int) -> tuple[dict[str, Any], bool]:
    node_data = repo.get_node_rtdb(node_id)
    meta = node_data.get("meta") or {}
    status = node_data.get("status") or {}
    live = node_data.get("live_sensors") or {}
    relay_state = node_data.get("relay_state") or {}
    active_cfg = node_data.get("active_config") or {}
    ml = node_data.get("ml_latest") or {}

    th = active_cfg.get("thresholds") or {}
    hb_ms = status.get("last_heartbeat_ms")
    updated_ms = live.get("updated_at_ms")

    reading_age_s: Any = int(max(0, now_ms - int(updated_ms)) / 1000) if isinstance(updated_ms, (int, float)) else "unknown"
    is_offline = not isinstance(hb_ms, (int, float)) or (now_ms - int(hb_ms)) > 60_000
    is_stale = not isinstance(updated_ms, (int, float)) or (now_ms - int(updated_ms)) > 90_000

    raw_temp = live.get("temp_smoothed") if live.get("temp_smoothed") is not None else live.get("temp_c")
    raw_do = live.get("do_smoothed") if live.get("do_smoothed") is not None else live.get("do_mg_l")
    raw_ph = live.get("ph_smoothed") if live.get("ph_smoothed") is not None else live.get("ph")
    raw_tds = live.get("tds_ppm")

    temp = float(raw_temp) if is_valid_temp_c(raw_temp) else None
    do = float(raw_do) if is_valid_do_mg_l(raw_do) else None
    ph = float(raw_ph) if is_valid_ph(raw_ph) else None
    tds = float(raw_tds) if is_valid_tds_ppm(raw_tds) else None

    nh3_raw = ml.get("nh3_mg_l")
    nh3 = float(nh3_raw) if isinstance(nh3_raw, (int, float)) else None

    feed_24h_g, protein_pct = repo.get_recent_feed_24h(node_id, now_ms - 86_400_000)
    last_feed_ms = repo.get_latest_feed_timestamp_ms(node_id)
    hours_since_feed = round((now_ms - last_feed_ms) / 3_600_000.0, 2) if last_feed_ms is not None else None

    day_pts = repo.get_telemetry_day_points(node_id, utc_day_key(now_ms))
    summary_24h = _summarize_24h(day_pts)

    recent_audit = repo.get_recent_audit_entries(node_id, limit_n=3)
    sanitized_audit = [
        {
            "relay": a.get("relay"),
            "prev_state": a.get("prev_state"),
            "new_state": a.get("new_state"),
            "source": a.get("source"),
            "reason_code": a.get("reason_code"),
        }
        for a in recent_audit
    ]

    do_crit = float(th.get("do_crit", 2.0))
    nh3_lethal = float(th.get("nh3_lethal", 0.20))
    emergency = (do is not None and do <= do_crit) or (nh3 is not None and nh3 >= nh3_lethal)

    feed_verdict = compute_feed_verdict(
        temp=temp,
        do=do,
        ph=ph,
        nh3=nh3,
        th=th,
        is_stale=is_stale,
        is_offline=is_offline,
        forecast_alert=bool(ml.get("forecast_alert", False)),
        anomaly_flag=bool(ml.get("anomaly_flag", False)),
        hours_since_feed=hours_since_feed,
    )

    ctx: dict[str, Any] = {
        "node_id": node_id,
        "source": live.get("source") or meta.get("data_source") or "unknown",
        "reading_age_s": reading_age_s,
        "is_stale": is_stale,
        "is_offline": is_offline,
        "species": active_cfg.get("species_id") or meta.get("active_species") or "tilapia",
        "thresholds": {
            "temp_min": th.get("temp_min", 25.0),
            "temp_max": th.get("temp_max", 30.0),
            "do_min": th.get("do_min", 4.5),
            "do_crit": do_crit,
            "ph_min": th.get("ph_min", 6.5),
            "ph_max": th.get("ph_max", 8.5),
            "nh3_max": th.get("nh3_max", 0.05),
            "nh3_lethal": nh3_lethal,
        },
        "sensors": {
            "temp_c": round(temp, 2) if temp is not None else "unknown",
            "do_mg_l": round(do, 2) if do is not None else "unknown",
            "ph": round(ph, 2) if ph is not None else "unknown",
            "tds_ppm": round(tds, 1) if tds is not None else "unknown",
        },
        "summary_24h": summary_24h,
        "ml": {
            "nh3_mg_l": round(nh3, 4) if nh3 is not None else "unknown",
            "risk_level": ml.get("risk_level", "unknown"),
            "f_nh3_pct": round(float(ml["f_nh3"]) * 100, 2) if isinstance(ml.get("f_nh3"), (int, float)) else "unknown",
            "do_forecast_1h": ml.get("do_forecast_1h") if ml.get("do_forecast_1h") is not None else "unknown",
            "do_forecast_3h": ml.get("do_forecast_3h") if ml.get("do_forecast_3h") is not None else "unknown",
            "forecast_alert": bool(ml.get("forecast_alert", False)),
            "anomaly_flag": bool(ml.get("anomaly_flag", False)),
        },
        "feed": {
            "feed_24h_g": round(feed_24h_g, 1),
            "protein_pct": protein_pct,
            "hours_since_feed": hours_since_feed if hours_since_feed is not None else "unknown",
        },
        "relays": relay_state.get("relays", "unknown"),
        "last_3_audit": sanitized_audit,
        "feed_verdict": feed_verdict,
    }
    return ctx, emergency


def _default_llm_call(messages: list[dict[str, str]]) -> str:
    settings = get_settings()
    if not settings.llm_api_key:
        raise RuntimeError("LLM_API_KEY is not configured")
    url = f"{settings.llm_base_url.rstrip('/')}/chat/completions"
    resp = httpx.post(
        url,
        headers={"Authorization": f"Bearer {settings.llm_api_key}"},
        json={
            "model": settings.llm_model,
            "messages": messages,
            "temperature": 0.2,
            "max_tokens": 350,
        },
        timeout=settings.llm_timeout_s,
    )
    resp.raise_for_status()
    data = resp.json()
    return str(data["choices"][0]["message"]["content"]).strip()


def handle_chat(
    req: ChatRequest,
    repo: RepoProtocol,
    now_ms: int,
    llm_call: Callable[[list[dict[str, str]]], str] = _default_llm_call,
) -> ChatResponse:
    lang = _detect_language(req.message)
    ctx, emergency = build_tank_context(repo, req.node_id, now_ms)

    # 1. Deterministic emergency reply in all 3 languages (even if LLM fails)
    if emergency:
        return ChatResponse(
            reply=build_emergency_reply(lang, ctx),
            used_context=ctx,
            emergency=True,
        )

    # 2. Polite off-topic refusal
    if _is_off_topic(req.message):
        return ChatResponse(
            reply=(
                "I am JalDrishti Sahayak, focused only on your fish tank's water quality, "
                "feeding, and aquaculture safety. Please ask a tank-related question."
            ),
            used_context=ctx,
            emergency=False,
        )

    # 3. Build system prompt + tank snapshot
    system_rules = PROMPT_PATH.read_text(encoding="utf-8")
    system_msg = f"{system_rules}\n\n<TANK_DATA>\n{json.dumps(ctx, indent=2)}\n</TANK_DATA>"
    messages: list[dict[str, str]] = [{"role": "system", "content": system_msg}]
    for h in req.history[-10:]:
        messages.append({"role": h.role, "content": h.content})
    messages.append({"role": "user", "content": req.message})

    # 4. Call LLM with timeout/error fallback + number verification guard
    try:
        raw_reply = llm_call(messages)
        if not raw_reply or not verify_reply_numbers(raw_reply, ctx):
            logger.warning("Chat reply failed number verification; replacing with deterministic summary.")
            reply = build_deterministic_summary(lang, ctx)
        else:
            reply = raw_reply
    except Exception as exc:
        logger.warning("LLM call failed (%s); returning deterministic summary.", exc)
        reply = build_deterministic_summary(lang, ctx)

    return ChatResponse(reply=reply, used_context=ctx, emergency=False)
