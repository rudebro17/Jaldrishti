# JalDrishti — Project Status & Handover

**Current Stage:** Stage 14 (JalDrishti Sahayak — Grounded AI Assistant) Completed; Stage 7 remains **PARTIAL** awaiting hardware answers
**Last Updated:** 2026-12-31

## 1. Architecture
- **Monorepo:** npm workspaces (`apps/web`, `apps/simulator`, `packages/core`), Python FastAPI + scikit-learn service (`services/ml`), Firebase rules/scripts (`firebase/`), and C++ firmware (`firmware/esp32`).
- **JalDrishti Sahayak (`services/ml/app/chat.py`, `services/ml/app/prompts/sahayak_system.txt`):**
  - `POST /api/v1/chat`: verifies Firebase ID token; server loads RTDB (`meta`, `status`, `live_sensors`, `relay_state`, `active_config`, `ml_latest`) + Firestore (`telemetry_days` 24h summary, `feed_logs` 24h & last feed time, last 3 `action_audit` entries).
  - **LLM:** Groq OpenAI-compatible API (`LLM_BASE_URL=https://api.groq.com/openai/v1`, `LLM_MODEL=openai/gpt-oss-120b`, verified available on Groq).
  - **Safety & Grounding:** Deterministic feed-safety verdict (`safe`, `wait`, `do not feed`, `cannot tell`), deterministic 3-language (English, Hindi, Hinglish) emergency reply when `DO <= do_crit` or `NH3 >= nh3_lethal` (even if LLM fails), off-topic refusal, prompt-injection defense (`<TANK_DATA>` isolation), and `verify_reply_numbers` guard that replaces any ungrounded numeric figure with the deterministic summary.
- **Web Chat UI (`apps/web/src/routes/AssistantPage.tsx`):**
  - Quick-prompt chips, 10-message history cap, emergency badge, collapsible `"Data used"` context viewer, timeout (`12 s`) and rate-limit (`429`) error handling.

## 2. Environment Variables (`services/ml/.env.example`)
- `LLM_BASE_URL=https://api.groq.com/openai/v1`
- `LLM_API_KEY` (server-side only; never in browser JS)
- `LLM_MODEL=openai/gpt-oss-120b`
- `LLM_TIMEOUT_S=10.0`

## 3. Key Paths Added/Modified in Stage 14
- `services/ml/app/prompts/sahayak_system.txt`
- `services/ml/app/chat.py`
- `services/ml/app/{config,schemas,firebase_repo,worker,routers}.py`
- `services/ml/tests/test_chat.py` & `services/ml/tests/test_service.py`
- `apps/web/src/lib/api.ts` (`requestChat`)
- `apps/web/src/routes/AssistantPage.tsx` & `apps/web/src/App.tsx`
- `apps/web/src/__tests__/assistant.test.tsx`
- `docs/DECISIONS.md` (`D19` -> `ADOPTED`)

## 4. Known Issues, Limits & Pending Tasks
- **Unbuilt web route remaining:** `/history` still shows `"Not built yet"`.
- **Stage 7 Pending (5 Hardware Questions):** Board type, sensor modules/voltages, pin map, meaning of `62` (`D18`), relay polarity & `IN1–IN4` mapping.
- **D18** remains `OPEN` in `docs/DECISIONS.md`.
