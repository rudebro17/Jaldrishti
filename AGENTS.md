# JalDrishti — Standing Agent Rules

This file governs every automated and human contributor working in this repository. Keep it under 12,000 bytes.

## 1. Mandatory Read Order
Before modifying any code or documentation, read these files in order:
1. `docs/CONTRACT.md` — **Highest precedence.** Overrides `docs/MASTER_SPEC.md` wherever they differ.
2. `docs/MASTER_SPEC.md` — Complete engineering, aquaculture, ML, and UI specification.
3. `PROJECT_STATUS.md` — Current stage, completed work, schemas, known issues, and next-stage instructions.

## 2. Stage Discipline
- Execute **one stage per prompt**. Do not implement future stages ahead of schedule.
- Stop after completing the current stage's handover and verification report, and wait for the next prompt.
- Reuse existing working code and configs; do not delete existing files without explicitly stating why.

## 3. Schema & Contract Integrity
- **No invented schemas.** Every data shape, field name, unit suffix (`_ms`, `_s`, `_c`, `_mg_l`, `_ppm`, `_l`), enum, and RTDB/Firestore path must match `docs/CONTRACT.md`.
- Record every architectural or schema change in `docs/DECISIONS.md`. Never change a schema silently.
- Every later TypeScript package or app must import shared types, Zod schemas, and chemistry/smoothing maths from `@jaldrishti/core` (`packages/core`).
- Python (Pydantic) and C++ firmware must mirror `packages/core` and prove parity against `shared/test-vectors/`.

## 4. Security & Secrets
- **No secrets in git.** Never commit `.env` files, API keys, LLM tokens, Firebase Admin service account JSONs, or Wi-Fi credentials.
- Only commit `.env.example` templates with placeholder values.
- Never call LLM APIs directly from browser JavaScript with hardcoded keys.
- Deny-by-default security rules; no anonymous writes; logical relays are always `1 = ON`, `0 = OFF` (Active-LOW inversion happens only in firmware GPIO writes).

## 5. Honesty & UI Integrity
- **No dead buttons.** Do not render interactive controls that do nothing or silently fail.
- **No fake success.** Never show success before confirmation from the backend/device. Every data view must handle loading, empty, error, and stale states.
- **No invented accuracy or test results.** Only report exact command outputs that actually ran. Never fabricate ML metrics, sensor readings, or validation scores.
- **Label simulated and estimated data.** Always clearly distinguish `source: "simulated"` from `source: "real"`, and label virtual ammonia (NH3) as an estimate.
