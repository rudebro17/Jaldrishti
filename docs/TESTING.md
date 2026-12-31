# Testing Matrix — JalDrishti

Results recorded honestly as `PASS`, `FAIL`, or `NOT RUN` based on actual execution in this repository.

| Area | Status | Evidence / Notes |
| --- | --- | --- |
| Validation & limits (`null`, `NaN`, `-127`, `85`) | **PASS** | `packages/core/src/__tests__/core.test.ts` + `deviation.test.ts` |
| 5-sample moving average & fault clear | **PASS** | `packages/core/src/__tests__/core.test.ts` (`5,6,5,6,5` -> `5.4`, clears on fault) |
| Hysteresis & DO jitter (`4.4 / 4.6` no chatter) | **PASS** | `packages/core/src/__tests__/relays.test.ts` + `shared/test-vectors/relays.json` |
| Critical override (`DO 1.8` bypasses cooldown) | **PASS** | `packages/core/src/__tests__/relays.test.ts` |
| Probe failure (`-127`/`85` heater OFF, `null` DO air ON) | **PASS** | `packages/core/src/__tests__/relays.test.ts` + `apps/web/src/__tests__/dashboard.test.tsx` |
| Relay consistency & C++ parity (`relays.json`) | **PASS** | `g++ -std=c++14` native test (`firmware/esp32/test/test_rules/test_main.cpp`) |
| Active-LOW GPIO hardware polarity | **NOT RUN** | Hardware-independent Stage 7 `PARTIAL`; awaiting 5 bench hardware answers |
| Internet loss & 60 s `LOCAL_FAILSAFE` recovery | **PASS** | `packages/core/src/__tests__/relays.test.ts` + `apps/simulator/src/__tests__/model.test.ts` |
| Firebase loss / outage handling | **PASS** | `services/ml/tests/test_service.py` (`503 FIREBASE_OPERATION_FAILED`) + `dashboard.test.tsx` |
| ML down / checksum mismatch fallback | **PASS** | `apps/web/src/__tests__/api.test.ts` + `services/ml/tests/test_ml.py` |
| Chemistry parity (TS & Python within `1e-6`) | **PASS** | `core.test.ts` + `test_service.py` against `shared/test-vectors/chemistry.json` |
| Chat grounding, injection & number guard | **PASS** | `services/ml/tests/test_chat.py` + `apps/web/src/__tests__/assistant.test.tsx` |
| Permissions (viewer/operator/admin/device) | **PASS** | UI role tests (`control`, `feed`, `alerts`, `validation`) pass; `npm run test:rules` **NOT RUN** (no Java/`firebase` CLI on PATH) |
| Responsive UI & WCAG AA (`>= 4.5:1`) | **PASS** | `apps/web/src/__tests__/kit.test.tsx` (22 contrast checks); live Chrome DevTools viewport check **NOT RUN** (`DevToolsActivePort` ENOENT) |
| Demo Director 3x clean reset | **PASS** | `apps/web/src/__tests__/demo_director.test.tsx` |
| Playwright E2E (`apps/web/e2e/demo.spec.ts`) | **NOT RUN** | Spec authored; requires live emulators + Playwright browser install |
