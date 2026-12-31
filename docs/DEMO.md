# JalDrishti — 3-Minute Live Demo & Judge Q&A

## 1. 3-Minute Narration Script (Using Demo Director on `sim_tank`)
1. **0:00–0:30 — Sense & Provenance:** Open `/` on `sim_tank`. Point out the `SIMULATED` banner, 4 smoothed Sense cards (`Temp`, `DO`, `pH`, `TDS`), species ideal bands, and the live **Ammonia Toxicity Multiplier** (`f_NH3`% vs `25°C/pH 7`). Click **Run 3-min Demo** in Demo Director.
2. **0:30–1:00 — Feed & Post-Feed Load:** Switch to `/feed` (or show post-feed step). Point out **Show the Maths** (Ebeling et al. 2006 + Emerson et al. 1975) and the **What-If Calculator**.
3. **1:00–1:45 — Predict & Early Action:** Watch `DO` fall; `Predict` band raises the **Early Warning** banner and dashed 1–3h forecast line *before* DO crosses `do_min`, and `air_pump` turns ON (`AIR_ML_ON` / `AIR_CRITICAL_ON`).
4. **1:45–2:15 — Recovery & Probe Fault (`-127` / null DO):** Show recovery, then `probe_fault`: UI displays `"Check probe"` (never `0`), heater forces OFF, air pump forces ON.
5. **2:15–2:40 — Offline Failover & Alerts:** `internet_drop` triggers `"Offline: local failsafe expected"` at `> 60 s` and `StaleOverlay` dims readings. Open `/alerts` to show deduplicated alerts, Telegram delivery, and the **Action Audit Trail**.
6. **2:40–3:00 — Grounded AI & Roadmap:** Open `/assistant`, tap `"Is it safe to feed right now?"` or ask in Hinglish (`"abhi feed dalna safe hai kya?"`), expand **Data used**, then briefly show `/validation` and `/river` (`Concept preview, simulated data`).

## 2. Hardware Segment (When Bench Hardware Is Connected)
1. Pull Wi-Fi / hotspot from the ESP32.
2. Lower the test DO input below `do_min` (or inject `-127` on Temp).
3. Observe the physical relay click ON for the air pump (and OFF for heater) within 2 s, even with zero internet.
4. Reconnect Wi-Fi and show `FAILSAFE_RECOVERY` in `/alerts` audit trail.

## 3. Backup Screen Recording Plan
- Record a clean 3-minute 1080p MP4 of the full Demo Director run + `/assistant` Hinglish query + `/alerts` Telegram screenshot before the event. Keep it on the desktop ready to play if venue Wi-Fi or Render cold-starts fail.

## 4. 15 Judge Questions & Truthful Answers
1. **Do you have an ammonia sensor?** No — ion-selective NH3 probes are expensive and drift. We estimate TAN from feed mass balance (Ebeling et al. 2006) + biofilter retention / RF, then compute toxic NH3 via Emerson et al. (1975). It is always labelled `ESTIMATED`.
2. **Is your ML model trained on real farm data?** No — Phase 1 `rf-v1` is trained on `2,400` synthetic rows (`SYNTHETIC` in `MODEL_CARD.md`) and explicitly states `"not validated on a real tank"`.
3. **Why not use Zambrano et al. (2021) directly?** We inspected `SmartSystems-UniAndes/FishFarming`: it has no `LICENSE` file and lacks `feed_grams`, `hours_since_feed`, and `delta_do_1h`. We never invent missing columns.
4. **What happens if Wi-Fi dies?** After 60 s without a server round-trip, the controller exits `MANUAL` and enters `LOCAL_FAILSAFE` using cached `active_config` thresholds.
5. **What if the ML service crashes or times out?** Hard safety rules never depend on ML. The web app falls back to client-side physics (`"service unavailable, physics estimate"`) after 5 s.
6. **How do you prevent relay chatter from noisy DO probes?** A 5-sample moving average (clears on fault), species hysteresis deadbands, 300 s cooldowns, and a 900 s ML latch.
7. **What if DO crashes during cooldown?** Critical DO (`<= do_crit`) and lethal NH3 (`>= nh3_lethal`) bypass cooldowns and manual mode to force the air pump ON immediately.
8. **What if a temperature probe disconnects (`-127` or `85`)?** Validity limits reject `<= 0`, `>= 55`, and `85`; the heater is forced OFF (`HEATER_PROBE_FAULT`).
9. **How do you stay on Firebase's free Spark plan?** Live telemetry overwrites RTDB `live_sensors`; Firestore `telemetry_days` logs only 1 point every 5 minutes (~288 writes/day/node, ~1.8% of the 20,000/day limit).
10. **Why Render + cron-job.org instead of Cloud Functions?** Spark plan has no Cloud Functions. A 1-minute `POST /api/v1/internal/tick` with `X-Tick-Secret` keeps Render warm and runs the idempotent worker.
11. **Can the browser forge relay states or audit logs?** No. RTDB `relay_state` is writable only by the `device` role, and Firestore `action_audit` / `telemetry_days` are writable only by the backend Admin SDK.
12. **Can the AI chatbot control relays or hallucinate numbers?** No. It has no relay-write capability, and `verify_reply_numbers` replaces any ungrounded number with a deterministic summary.
13. **What if someone puts prompt injection in feed notes?** `<TANK_DATA>` is isolated in the system prompt, and the feed-safety verdict is computed deterministically in Python.
14. **Is River Mode live on CPCB stretches?** No — `/river` is a `"Concept preview, simulated data"` demonstrating schema reuse (`mode: "river"`).
15. **What is still pending for hardware?** The 5 bench hardware answers (board, sensor voltages, pin map, `62` unit meaning, relay polarity/`IN1–IN4`) in `PROJECT_STATUS.md`.

## 5. Pre-Demo Checklist
- [ ] Relay clicks match UI (`1=ON, 0=OFF`, Active-LOW only in firmware)
- [ ] Wi-Fi kill test: 60 s failover + `LOCAL_FAILSAFE`
- [ ] Jitter test: `4.4 / 4.6` DO causes no relay chatter
- [ ] Critical override: `DO 1.8` during cooldown forces air ON immediately
- [ ] `-127` / `85` temp test forces heater OFF
- [ ] `GET /api/v1/health` warm (`model_loaded: true`)
- [ ] Phone hotspot ready + backup MP4 ready
- [ ] Read-only judge login works on phone (`360 px` width, no horizontal scroll)
- [ ] Hinglish chat (`"abhi feed dalna safe hai kya?"`) cites live values
- [ ] Telegram alert arrives with browser closed
- [ ] Charger and spare USB/jumper cables packed
