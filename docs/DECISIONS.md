# Architecture & Discrepancy Decision Register

Precedence: `docs/CONTRACT.md` overrides `docs/MASTER_SPEC.md` where they differ.
Record every future schema or architecture change here before editing code.

| ID  | Status  | Summary                                                                                          |
| --- | ------- | ------------------------------------------------------------------------------------------------ |
| D1  | ADOPTED | Monorepo with npm workspaces (`apps/web`, `apps/simulator`, `packages/core`) and shared core.    |
| D2  | ADOPTED | Standard units and field suffixes (`temp_c`, `do_mg_l`, `ph`, `tds_ppm`, `_ms`, `_s`).           |
| D3  | ADOPTED | Invalid probe readings represented as `null`, never `0`; 5-sample moving average clears on fault.|
| D4  | ADOPTED | Valid limits: temp >0 & <55 & !=85; DO 0..18; pH 2..13; TDS 0..5000.                             |
| D5  | ADOPTED | Logical relays are always `1=ON`, `0=OFF`; Active-LOW inversion only in firmware GPIO write.     |
| D6  | ADOPTED | RTDB node structure under `devices/{nodeId}` (`tank_1`, `sim_tank`, `river_demo`).               |
| D7  | ADOPTED | Firestore `telemetry_days/{YYYY-MM-DD}` stores 5-min points array (exempt from indexing).        |
| D8  | ADOPTED | Tilapia `do_min` standardized to `4.5` mg/L; species profiles start with `confirmed: false`.     |
| D9  | ADOPTED | Exact chemistry per Ebeling et al. (2006) & Emerson et al. (1975); missing data = `"unknown"`.   |
| D10 | ADOPTED | Fallback TAN retention factors: DO>=5: 0.20; 3<=DO<5: 0.45; DO<3: 0.80 (ASSUMPTION).             |
| D11 | ADOPTED | Relay precedence order per CONTRACT section 8 (safety overrides > MANUAL > rules > ML > hold).   |
| D12 | ADOPTED | Grow light ON 06:00–18:00 IST unless overheating (`temp_c >= temp_max + 1`); unknown clock -> OFF|
| D13 | ADOPTED | Cooldowns: 300 s min ON/OFF for heater & air; ML latch >= 900 s; ML fresh < 600 s online.        |
| D14 | ADOPTED | Heater guard (ASSUMPTION): ON for 1800 s with rise < 0.3 C -> OFF and alert.                     |
| D15 | ADOPTED | Offline failover: 60 s no server round-trip -> leave MANUAL, enter LOCAL_FAILSAFE.               |
| D16 | ADOPTED | Auth custom claims roles (`viewer`, `operator`, `admin`, `device`); deny by default.             |
| D17 | ADOPTED | FastAPI `/api/v1` endpoints, error envelope, and server-side `/chat` proxy with no browser key.  |
| D18 | ADOPTED | Confirmed: `62` in bench array `[28.4, 62, 7.1, 450]` was turbidity percent (`turbidity_pct`); no DO sensor is fitted on `tank_1` hardware. |
| D19 | ADOPTED | LLM provider set to Groq OpenAI-compatible API (`openai/gpt-oss-120b`); external alert channel set to Telegram Bot API (optional WhatsApp webhook). |
| D20 | ADOPTED | UI requires loading, empty, error, and stale states; never show success before confirmation.     |
| D21 | ADOPTED | Stage 2 web UI uses Tailwind CSS v4 + custom CSS variable tokens (light/dark, WCAG AA >=4.5:1), Space Grotesk + Noto Sans/Devanagari fonts, 150 ms transitions with reduced-motion support, and zero external component libraries. |
| D22 | ADOPTED | Added RTDB path `sim_control/sim_tank` (operator writes only) so the web app selects simulator scenario/speed without granting write access to `devices/sim_tank/live_sensors` or `status`. |
| D23 | ADOPTED | Allowed `operator` (in addition to `admin`) to write `devices/{nodeId}/meta/active_species` so species switching can atomically update `meta/active_species` and `active_config`. |
| D24 | ADOPTED | `feed_logs` uses `commandId` as the Firestore document ID so "Log and protect" retries and double-clicks are idempotent and cannot create duplicate feed entries. |
| D25 | ADOPTED | Added optional `turbidity_pct` (0..100) and `do_sensor_fitted` (boolean, default true) to `SensorFrame`. When `do_sensor_fitted: false`, `do_mg_l` is `null`, air pump is forced ON with `NO_DO_SENSOR`, no DO forecast is produced, and feed-based NH3 uses 0.80 retention (upper-bound estimate). |
