# JalDrishti — Project Status & Handover

**Current Stage:** Stage 13 (Validation, Calibration & River Preview) Completed; Stage 7 remains **PARTIAL** awaiting hardware answers
**Last Updated:** 2026-12-31

## 1. Architecture
- **Monorepo:** npm workspaces (`apps/web`, `apps/simulator`, `packages/core`), Python FastAPI + scikit-learn service (`services/ml`), Firebase rules/scripts (`firebase/`), and C++ firmware (`firmware/esp32`).
- **Validation & Calibration (`apps/web/src/routes/ValidationPage.tsx`, `apps/web/src/lib/validation.ts`):**
  - Test-kit entry snapshots live sensors and ML NH3 prediction, blocks stale/missing telemetry, converts `as_NH3` to `as_N` (`14.007 / 17.031`) while storing the original reading and `kit_basis`, computes MAE, bias, and `n` strictly per `source` (`"real"` vs `"simulated"`, never pooled; shows `"not enough readings"` below 5), renders a Predicted vs Kit SVG scatter plot, and exports Training CSV with units in headers.
  - Probe calibration log (admin-only) tracks `pH`, `DO`, `TDS`, `Temp` with method, before/after readings, and an amber warning after 30 days.
- **River Mode Preview (`apps/web/src/routes/RiverPage.tsx`):**
  - Uses the same `devices/{nodeId}` schema with `mode: "river"`, displays permanent `"Concept preview, simulated data"` banner, upstream vs downstream simulated cards, station delta, schematic SVG river diagram (no map API key), solar/GSM/LoRa future-work architecture note, and hides `/control` and `/feed` in `AppShell` when in river mode. No claims of pollution detection, accuracy, or CPCB integration.

## 2. Key Paths Added/Modified in Stage 13
- `apps/web/src/lib/validation.ts`
- `apps/web/src/hooks/useValidationAndCalibration.ts`
- `apps/web/src/lib/firebase/firestore.ts` (`subscribePilotValidations`, `savePilotValidation`, `subscribeCalibrations`, `saveCalibration`)
- `apps/web/src/routes/{ValidationPage,RiverPage}.tsx`
- `apps/web/src/components/shell/AppShell.tsx` & `apps/web/src/App.tsx` (mode-aware navigation)
- `apps/web/src/__tests__/validation_river.test.tsx`

## 3. Known Issues & Pending Tasks
- **Unbuilt web routes remaining:** `/history` and `/assistant` still show `"Not built yet"`.
- **Stage 7 Pending (5 Hardware Questions):** Board type, sensor modules/voltages, pin map, meaning of `62` (`D18`), relay polarity & `IN1–IN4` mapping.
- **D18 & D19** remain `OPEN` in `docs/DECISIONS.md`.
