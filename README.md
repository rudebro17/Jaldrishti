# JalDrishti — *Sense. Predict. Act.*

**See your water. Save your harvest.**  
Aquaculture & aquaponics water-quality monitoring, virtual un-ionized ammonia ($\text{NH}_3$) estimation, 1–3 h dissolved-oxygen forecasting, and 4-channel relay automation with 60 s offline failsafes.

## Architecture

```mermaid
flowchart LR
  MCU["ESP32 / Simulator (sim_tank)"] -->|"RTDB live_sensors, status, relay_state, events (2-5s)"| RTDB["Firebase RTDB"]
  RTDB -->|"WebSocket live UI"| WEB["React + Vite Web App (Firebase Hosting)"]
  WEB -->|"control, active_config, feed_logs"| RTDB
  CRON["cron-job.org (1 min)"] -->|"POST /api/v1/internal/tick (X-Tick-Secret)"| API["FastAPI + scikit-learn (Render)"]
  API -->|"ml_latest"| RTDB
  API -->|"telemetry_days (5-min), action_audit, alerts"| FS["Cloud Firestore"]
  API -->|"sendMessage"| TG["Telegram Bot"]
  WEB -->|"/api/v1/predict & /chat (ID token)"| API
```

## Workspaces & Services
- `packages/core` (`@jaldrishti/core`): Shared TypeScript + Zod schemas, chemistry (Ebeling et al. 2006; Emerson et al. 1975), 5-sample moving average, validity limits, deviation engine, and reference rule engine (`evaluateRelays`).
- `apps/web`: React 19 + Vite + Tailwind CSS v4 dashboard (`/`, `/control`, `/feed`, `/alerts`, `/validation`, `/assistant`, `/river`, `/login`).
- `apps/simulator`: Seeded physics-flavoured software tank (`sim_tank`) running `evaluateRelays`.
- `services/ml`: FastAPI + scikit-learn service (`/health`, `/model-info`, `/predict`, `/chat`, `/internal/tick`).
- `firmware/esp32`: Portable C++14 rule engine & filter + PlatformIO skeleton (`HW_UNSET` safety-guarded).

## Local Development

```bash
npm install
npm run lint
npm run typecheck
npm test
npm run build
```

## Deployment & Smoke Test

### 1. Firebase Hosting & Rules
```bash
npm run build -w @jaldrishti/web
firebase deploy --only hosting,database,firestore
```
**Smoke test:** Open your Hosting URL on a phone, sign in with the read-only judge account, and verify `/` renders without horizontal scroll or console errors.

### 2. Render (`services/ml`)
- Deploy `services/ml/render.yaml` (`rootDir: services/ml`, `healthCheckPath: /api/v1/health`).
- Set env vars: `FIREBASE_DATABASE_URL`, `FIREBASE_PROJECT_ID`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `TICK_SECRET`, `ALLOWED_ORIGINS`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL=openai/gpt-oss-120b`.
- **Smoke test:** `curl https://<render-url>/api/v1/health` returns `{"status":"ok",...,"model_loaded":true}`.

### 3. Rollback Steps
- **Firebase Hosting:** `firebase hosting:rollback` (or select previous release in Firebase Console → Hosting).
- **Render:** In Render Dashboard → Deploys → click **Rollback** on the last healthy deploy.
- **Rules:** Re-deploy previous `database.rules.json` / `firestore.rules` from git tag.
