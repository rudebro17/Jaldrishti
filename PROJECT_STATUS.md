# JalDrishti — Project Status & Handover

**Current Stage:** Stage 3 of 15 (Completed)
**Last Updated:** 2026-12-31

## 1. Architecture
- **Monorepo:** npm workspaces (`apps/web`, `apps/simulator`, `packages/core`) with strict TypeScript, ESLint v9, Prettier, and Vitest.
- **Shared Core (`@jaldrishti/core`):** Single source of truth for CONTRACT section 12 types (Zod schemas), chemistry (section 7), 5-sample moving average (clears on fault), validity limits (section 2), unit formatting (IST), and rule engine I/O types.
- **Web App (`@jaldrishti/web`):** React 19 + Vite 8 + Tailwind CSS v4 + React Router v7 + Lucide icons + Firebase JS SDK v11 (typed, Zod-validated subscriptions & writes in `apps/web/src/lib/firebase/`).
- **Simulator (`@jaldrishti/simulator`):** Seeded deterministic physics-flavoured tank model (`TankSimulation`) signing in with a `device`-role account (never admin), publishing `status` and `live_sensors` (`source: "simulated"`) every 2 s strictly to `devices/sim_tank`, and listening to `sim_control/sim_tank` for operator scenario switches.
- **Firebase (Spark plan):** Deny-by-default RTDB & Firestore rules, emulator config (`firebase.json`), field exemption index on `telemetry_days.points`, admin scripts for custom claims, read-only judge account, seeding, and one-command local dev stack (`npm run dev:stack`).

## 2. Completed Stages & Features
- **Stage 1:** Monorepo, standing rules (`AGENTS.md`), `@jaldrishti/core`, `shared/species.json`, `shared/test-vectors/chemistry.json`, `.env.example`, `.gitignore`, `docs/DECISIONS.md`, `docs/TESTING.md`, `.github/workflows/ci.yml`.
- **Stage 2:** Design tokens (`tokens.css`), light/dark themes, brand wordmark & favicon, 16-component kit (`apps/web/src/components/kit/`), responsive `AppShell`, `DashboardPage` (`1. Sense`, `2. Predict`, `3. Act`), dev-only `/_kit`, and honest `"Not built yet"` routes.
- **Stage 3 — Firebase Security, Auth, Seeds & Simulator:**
  - `firebase.json`, `.firebaserc`, `database.rules.json`, `firestore.rules`, `firestore.indexes.json` (exempts `telemetry_days.points`).
  - `docs/CONTRACT.md` & `docs/DECISIONS.md` (`D22`): added operator-only `sim_control/sim_tank` path.
  - `apps/web/src/lib/firebase/{config,rtdb,auth,index}.ts`: Zod-validated subscribe/write helpers (invalid payloads surface explicit errors), email/password auth helpers, custom claim role parsing.
  - `apps/web/src/routes/LoginPage.tsx` wired at `/login`.
  - `apps/simulator/src/model.ts` & `index.ts`: 9 repeatable scenarios (`normal`, `do_fall`, `do_crash`, `post_feed`, `temp_low`, `temp_high`, `probe_fault`, `recovery`, `internet_drop`) with DO quantization jitter, relay physics inputs (ready for Stage 6), CLI (`--scenario`, `--speed`, `--seed`, `--node`, `--dry-run`), refuses any node other than `sim_tank`.
  - `firebase/scripts/{set-claims,create-judge-user,seed,dev-stack}.mjs`.
  - `firebase/tests/rules.test.ts`: `@firebase/rules-unit-testing` suite for anonymous, viewer, operator, admin, and device roles.

## 3. Security Rules Summary
- **Default:** Deny all reads and writes on both RTDB and Firestore.
- **RTDB (`database.rules.json`):**
  - `devices/{nodeId}` read: `viewer`, `operator`, `admin`, or `device` matching `node_id == $nodeId`.
  - `meta`: `admin` writes only.
  - `status`, `live_sensors`, `relay_state`, `events`: `device` matching `node_id == $nodeId` writes only (clients can **never** write `relay_state`).
  - `control` (with `expires_at_ms - issued_at_ms <= 600000`), `active_config`: `operator` or `admin` writes.
  - `ml_latest`: `.write: false` (Admin SDK service only).
  - `sim_control/sim_tank`: read by `operator`/`admin`/`device(sim_tank)`; write strictly by `operator`.
- **Firestore (`firestore.rules`):**
  - `species_profiles`: read by readers, write by `admin`.
  - `users/{uid}`: read self or `admin`, write by `admin`.
  - `telemetry_days` & `action_audit`: read by readers, **write false** (Admin SDK service only).
  - `feed_logs`: read by readers, create by `operator`/`admin` with field checks.
  - `alerts`: read by readers, update only `acknowledged`/`acknowledged_at` by `operator`/`admin`.
  - `pilot_validations`: create by `operator`/`admin`. `calibrations`: create by `admin`.

## 4. Environment Variables (No secrets committed)
- `apps/web/.env.example`: `VITE_FIREBASE_*`, `VITE_ML_API_BASE_URL`, `VITE_DEFAULT_NODE_ID`, `VITE_USE_FIREBASE_EMULATORS`
- `apps/simulator/.env.example`: `FIREBASE_DATABASE_URL`, `FIREBASE_API_KEY`, `FIREBASE_USE_EMULATORS`, `SIM_DEVICE_EMAIL`, `SIM_DEVICE_PASSWORD`, `SIM_NODE_ID`, `SIM_INTERVAL_S`, `SIM_SCENARIO`
- `firebase/scripts/create-judge-user.mjs`: `JUDGE_EMAIL`, `JUDGE_PASSWORD` (min 8 chars), plus `GOOGLE_APPLICATION_CREDENTIALS` (for live) or emulator env vars.

## 5. Firebase Console Setup Steps (Manual — You Must Do Once)
1. Create a Firebase project on the free **Spark plan**.
2. Enable **Authentication → Sign-in method → Email/Password**.
3. Create **Realtime Database** (start in locked mode; deploy `database.rules.json` via `firebase deploy --only database`).
4. Create **Cloud Firestore** (deploy `firestore.rules` & `firestore.indexes.json` via `firebase deploy --only firestore`).
5. Register a Web App in Project Settings and copy the config values into `apps/web/.env.local` (never commit `.env.local`).
6. Create Auth users (admin, operator, `sim-tank` device) and run `node firebase/scripts/set-claims.mjs <email> <role> [node_id]` with `GOOGLE_APPLICATION_CREDENTIALS` pointing to your local (untracked!) service account JSON.
7. Set `JUDGE_EMAIL` and `JUDGE_PASSWORD` env vars and run `node firebase/scripts/create-judge-user.mjs`.
8. Run `node firebase/scripts/seed.mjs` to populate `species_profiles`, `sim_tank`, `tank_1`, and `river_demo`.

## 6. Dependencies Added in Stage 3
- `apps/web`: `firebase` (`^11.9.0`), `zod` (`^3.24.1`); aligned `vite` (`^8.0.0`) with `@vitejs/plugin-react` (`^6.4.0`).
- `apps/simulator`: `firebase` (`^11.9.0`).
- Root `devDependencies`: `firebase-admin` (`^13.4.0`), `@firebase/rules-unit-testing` (`^4.0.1`), `eslint-plugin-react-hooks` (`^5.2.0`), `jsdom` (`^26.1.0`).

## 7. Known Issues & Open Decisions
- **Emulator rules tests not executed in this environment:** `java` and global `firebase` CLI are not installed on PATH on this machine. Run `npm run test:rules` once Java and `firebase-tools` are installed.
- **D18 (OPEN):** Confirm exact sensor order/scaling in bench array `[28.4, 62, 7.1, 450]`.
- **D19 (OPEN):** Confirm LLM provider (Groq vs xAI Grok) and external alert webhook channel.
- Chrome DevTools live viewport check (`360/768/1440px`) from Stage 2 still pending Chrome remote debugging.
- `vite build` prints a harmless chunk-size advisory because Firebase SDK increases bundle to `688 kB` (`208 kB` gzipped). Code-splitting can be added in a later polish stage.

## 8. Next-Stage Instructions
- Next stage (Stage 4): follow the user's Stage 4 prompt.
- Always run the mandatory read order (`docs/CONTRACT.md` -> `docs/MASTER_SPEC.md` -> `PROJECT_STATUS.md`) before modifying code.
