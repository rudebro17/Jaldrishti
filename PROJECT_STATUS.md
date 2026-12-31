# JalDrishti — Project Status & Handover

**Current Stage:** Stage 11 (Phase 1 ML Pipeline & Predict UI) Completed; Stage 7 remains **PARTIAL** awaiting hardware answers
**Last Updated:** 2026-12-31

## 1. Architecture
- **Monorepo:** npm workspaces (`apps/web`, `apps/simulator`, `packages/core`), Python FastAPI + scikit-learn service (`services/ml`), Firebase rules/scripts (`firebase/`), and C++ firmware (`firmware/esp32`).
- **ML Pipeline (`services/ml/`):**
  - `anomaly.py`: runs first (validity limits, per-minute jumps, 30+ min frozen probe while temp changes; does not flag short-window quantised DO; suspect DO sets `ml_actions.air_pump = 1`).
  - `forecaster.py`: weighted DO/Temp slope over 60 min with explicit post-feed & night penalties; `h1 = do + slope`, `h3 = do + 2.5*slope` clamped `0..14`; `< 30 min` or relay transition in window -> `"insufficient data"`.
  - `train_phase1.py`: deterministic (`seed=42`) whole-episode split (`64` train / `16` test episodes, `1920` / `480` rows), `RandomForestRegressor(n_estimators=100, max_depth=10, random_state=42)` + Emerson `f_NH3`.
  - `model_loader.py`: SHA-256 checksum verification (`nh3_rf_v1.sha256`); falls back cleanly to `physics-v1` on missing/corrupt model.
- **Web App (`@jaldrishti/web`):** `PredictSection.tsx` in Band `2. Predict` renders forecast strip, early-warning banner, dashed 1–3h DO forecast SVG chart, probe fault badge, model version, and `Expired ML` status.

## 2. Real Metrics (`SYNTHETIC` — Not Validated on a Real Tank)
- **NH3 / TAN Held-Out Episode Evaluation (`services/ml/models/metrics.json`):**
  - RandomForest (`rf-v1`): TAN MAE = `0.07856` mg/L, TAN RMSE = `0.1109` mg/L, NH3 MAE = `0.002362` mg/L
  - Retention Heuristic: TAN MAE = `0.3536` mg/L, NH3 MAE = `0.020619` mg/L
- **Forecaster Backtest vs Persistence (`SYNTHETIC`, 20 episodes):**
  - Forecaster MAE: 1h = `0.2091` mg/L, 3h = `0.4599` mg/L
  - Persistence MAE: 1h = `0.7871` mg/L, 3h = `1.6568` mg/L
  - Missed crashes = `0`, False alarms = `0`, Mean warning lead time = `74.5` min
- **Zambrano et al. (`SmartSystems-UniAndes/FishFarming`) Inspection:**
  - Repo has **no `LICENSE` file** and `On-Site Measurements.xlsx` lacks `feed_grams`, `hours_since_feed`, and `delta_do_1h`, so it was not merged into the 7-feature RF.

## 3. Model Artifacts & Key Paths
- `services/ml/train_phase1.py`
- `services/ml/models/{nh3_rf_v1.joblib,nh3_rf_v1.sha256,metrics.json,MODEL_CARD.md}`
- `services/ml/app/{anomaly,forecaster,model_loader,inference,routers,schemas,worker}.py`
- `services/ml/tests/{test_ml,test_service}.py`
- `apps/web/src/components/dashboard/PredictSection.tsx` & `apps/web/src/__tests__/predict.test.tsx`

## 4. Known Issues, Limits & Pending Tasks
- **Not validated on a real tank:** All RF and forecaster metrics are `SYNTHETIC`; pilot drop-kit validation is required before relying on absolute NH3 values.
- **Stage 7 Pending (5 Hardware Questions):** Board type, sensor modules/voltages, pin map, meaning of `62` (`D18`), relay polarity & `IN1–IN4` mapping.
- **D18 & D19** remain `OPEN` in `docs/DECISIONS.md`.
