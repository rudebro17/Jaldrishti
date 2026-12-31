# Testing Matrix — JalDrishti

| Area                     | Test Type | What Is Verified                                                       | Current Stage |
| ------------------------ | --------- | ---------------------------------------------------------------------- | ------------- |
| Chemistry (`packages/core`) | Unit   | `pKa`, `f_NH3`, `daily_tan_kg`, `delta_tan_mg_l` vs `shared/test-vectors/chemistry.json`; retention & risk tiers | Stage 1 ✅ |
| Smoothing (`packages/core`) | Unit   | 5-sample moving average (`5,6,5,6,5`), window eviction, clear on fault | Stage 1 ✅ |
| Validity (`packages/core`)  | Unit   | Rejects `null`, `NaN`, `-127`, `85`, out-of-range; accepts valid values| Stage 1 ✅ |
| Schemas (`packages/core`)   | Unit   | Zod accept/reject cases for all CONTRACT section 12 types & species    | Stage 1 ✅ |
| Rule Engine                 | Unit   | Hysteresis, cooldowns, critical overrides, heater guard, feed timers   | Planned       |
| Firebase Rules              | Emul.  | Role-based RTDB/Firestore access, deny-by-default, no anonymous writes | Planned       |
| ML Service (Python)         | Unit   | Parity against `shared/test-vectors/chemistry.json`, `/predict`, `/chat` | Planned     |
| Web App                     | E2E    | Loading/empty/error/stale states, manual override, feed log, charts    | Planned       |
| ESP32 Firmware              | HIL    | Active-LOW GPIO, 60 s offline failover, DS18B20 `-127`/`85` fault      | Planned       |

## Running Stage 1 Tests

```bash
npm run lint
npm run typecheck
npm test
npm run build
```
