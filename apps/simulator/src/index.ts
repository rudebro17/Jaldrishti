import { initializeApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { connectDatabaseEmulator, getDatabase, onValue, ref, set } from 'firebase/database';
import { connectAuthEmulator } from 'firebase/auth';
import type { DeviceStatus } from '@jaldrishti/core';
import {
  ALLOWED_SIM_NODE_ID,
  assertSimNodeAllowed,
  SCENARIOS,
  TankSimulation,
  type ScenarioName,
} from './model.js';

export * from './model.js';

function parseArgs(argv: string[]) {
  let scenario: ScenarioName = (process.env.SIM_SCENARIO as ScenarioName) ?? 'normal';
  let speed = 1;
  let seed = 42;
  let nodeId = process.env.SIM_NODE_ID ?? ALLOWED_SIM_NODE_ID;
  let dryRun = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--scenario' && argv[i + 1]) {
      const val = argv[++i] as ScenarioName;
      if (!SCENARIOS.includes(val)) {
        throw new Error(`Invalid scenario "${val}". Valid: ${SCENARIOS.join(', ')}`);
      }
      scenario = val;
    } else if (arg === '--speed' && argv[i + 1]) {
      speed = Number(argv[++i]);
      if (!Number.isFinite(speed) || speed <= 0 || speed > 20) {
        throw new Error('Speed must be between 0 (exclusive) and 20.');
      }
    } else if (arg === '--seed' && argv[i + 1]) {
      seed = Number(argv[++i]);
    } else if (arg === '--node' && argv[i + 1]) {
      nodeId = argv[++i]!;
    } else if (arg === '--dry-run') {
      dryRun = true;
    }
  }

  return { scenario, speed, seed, nodeId, dryRun };
}

async function main() {
  const { scenario, speed, seed, nodeId, dryRun } = parseArgs(process.argv.slice(2));
  assertSimNodeAllowed(nodeId);

  const sim = new TankSimulation({ scenario, seed });
  const baseIntervalMs = 2000;
  let currentSpeed = speed;

  if (dryRun) {
    console.log(`[simulator] DRY RUN scenario=${scenario} speed=${speed} seed=${seed}`);
    for (let i = 0; i < 5; i++) {
      const frame = sim.step(2 * currentSpeed, Date.now() + i * baseIntervalMs);
      console.log(JSON.stringify(frame));
    }
    return;
  }

  const dbUrl = process.env.FIREBASE_DATABASE_URL;
  const apiKey = process.env.FIREBASE_API_KEY ?? 'demo-api-key';
  const email = process.env.SIM_DEVICE_EMAIL;
  const password = process.env.SIM_DEVICE_PASSWORD;
  const useEmulator = process.env.FIREBASE_USE_EMULATORS === 'true';

  if (!dbUrl || !email || !password) {
    throw new Error(
      'Missing FIREBASE_DATABASE_URL, SIM_DEVICE_EMAIL, or SIM_DEVICE_PASSWORD environment variables.',
    );
  }

  const app = initializeApp({ apiKey, databaseURL: dbUrl });
  const auth = getAuth(app);
  const db = getDatabase(app);

  if (useEmulator) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectDatabaseEmulator(db, '127.0.0.1', 9000);
  }

  // Sign in strictly with device-role account (never admin)
  await signInWithEmailAndPassword(auth, email, password);
  console.log(`[simulator] Signed in as device account for ${nodeId}`);

  // Listen to operator-only sim_control/sim_tank for live scenario switches
  onValue(ref(db, `sim_control/${ALLOWED_SIM_NODE_ID}`), (snapshot) => {
    const val = snapshot.val() as { scenario?: string; speed?: number } | null;
    if (!val) return;
    if (val.scenario && SCENARIOS.includes(val.scenario as ScenarioName)) {
      if (sim.getScenario() !== val.scenario) {
        sim.setScenario(val.scenario as ScenarioName);
        console.log(`[simulator] Switched scenario -> ${val.scenario}`);
      }
    }
    if (typeof val.speed === 'number' && val.speed > 0 && val.speed <= 20) {
      currentSpeed = val.speed;
    }
  });

  const tick = async () => {
    const nowMs = Date.now();
    const frame = sim.step(2 * currentSpeed, nowMs);

    if (!sim.shouldPublish()) {
      console.log(`[simulator] internet_drop active — suppressing RTDB write`);
      return;
    }

    const status: DeviceStatus = {
      last_heartbeat_ms: nowMs,
      firmware_mode: 'ONLINE_AUTO',
      fw_version: 'sim-0.1.0',
      config_version: 1,
    };

    await Promise.all([
      set(ref(db, `devices/${ALLOWED_SIM_NODE_ID}/live_sensors`), frame),
      set(ref(db, `devices/${ALLOWED_SIM_NODE_ID}/status`), status),
    ]);
  };

  await tick();
  setInterval(() => {
    void tick().catch((err) => console.error('[simulator] write failed:', err));
  }, baseIntervalMs);
}

const isMain = process.argv[1]?.includes('simulator') && !process.env.VITEST;
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
