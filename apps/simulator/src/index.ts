import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import {
  connectDatabaseEmulator,
  getDatabase,
  onValue,
  push,
  ref,
  set,
} from 'firebase/database';
import {
  ActiveConfigSchema,
  ControlSchema,
  createInitialControllerState,
  evaluateRelays,
  MlLatestSchema,
  RelayStateSchema,
  type ActiveConfig,
  type Control,
  type DeviceStatus,
  type IstClockInput,
  type MlLatest,
  type RelayState,
} from '@jaldrishti/core';
import {
  ALLOWED_SIM_NODE_ID,
  assertSimNodeAllowed,
  SCENARIOS,
  TankSimulation,
  type ScenarioName,
} from './model.js';

export * from './model.js';

function getIstClock(nowMs: number): IstClockInput {
  const parts = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(nowMs));
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 'NaN');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 'NaN');
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
    return { valid: false, hour: null, minute: null };
  }
  return { valid: true, hour, minute };
}

const DEFAULT_CONFIG: ActiveConfig = {
  version: 1,
  species_id: 'tilapia',
  thresholds: {
    temp_min: 25.0,
    temp_max: 30.0,
    temp_hyst: 1.5,
    ph_min: 6.5,
    ph_max: 8.5,
    do_min: 4.5,
    do_ideal_max: 6.0,
    do_crit: 2.0,
    do_hyst: 1.0,
    tds_max: 800,
    nh3_caution: 0.02,
    nh3_max: 0.05,
    nh3_lethal: 0.2,
  },
  cooldowns: {
    heater_min_s: 300,
    air_pump_min_s: 300,
    ml_latch_min_s: 900,
    heater_guard_s: 1800,
  },
  schedules: {
    grow_light_on: '06:00',
    grow_light_off: '18:00',
    feed_pause_s: 900,
    post_feed_aeration_s: 2700,
  },
};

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
  let currentConfig: ActiveConfig = DEFAULT_CONFIG;
  let currentControl: Control = { mode: 'AUTO' };
  let currentMl: MlLatest | null = null;
  let controllerState = createInitialControllerState(Date.now());

  if (dryRun) {
    console.log(`[simulator] DRY RUN scenario=${scenario} speed=${speed} seed=${seed}`);
    for (let i = 0; i < 5; i++) {
      const nowMs = Date.now() + i * baseIntervalMs;
      const frame = sim.step(2 * currentSpeed, nowMs, controllerState.relays);
      const evalRes = evaluateRelays(
        frame,
        currentMl,
        currentConfig,
        currentControl,
        controllerState,
        nowMs,
        getIstClock(nowMs),
      );
      controllerState = evalRes.nextState;
      console.log(JSON.stringify({ frame, relays: evalRes.relays, reasons: evalRes.reasons }));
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

  await signInWithEmailAndPassword(auth, email, password);
  console.log(`[simulator] Signed in as device account for ${nodeId}`);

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

  onValue(ref(db, `devices/${ALLOWED_SIM_NODE_ID}/active_config`), (snapshot) => {
    const parsed = ActiveConfigSchema.safeParse(snapshot.val());
    if (parsed.success) {
      currentConfig = parsed.data;
      console.log(`[simulator] Acknowledged config_version=${currentConfig.version}`);
    }
  });

  onValue(ref(db, `devices/${ALLOWED_SIM_NODE_ID}/control`), (snapshot) => {
    const parsed = ControlSchema.safeParse(snapshot.val());
    if (parsed.success) {
      currentControl = parsed.data;
    }
  });

  onValue(ref(db, `devices/${ALLOWED_SIM_NODE_ID}/ml_latest`), (snapshot) => {
    const parsed = MlLatestSchema.safeParse(snapshot.val());
    currentMl = parsed.success ? parsed.data : null;
  });

  const tick = async () => {
    const nowMs = Date.now();
    const frame = sim.step(2 * currentSpeed, nowMs, controllerState.relays);
    const wasInFailsafe = controllerState.in_failsafe;

    const evalRes = evaluateRelays(
      frame,
      currentMl,
      currentConfig,
      currentControl,
      controllerState,
      nowMs,
      getIstClock(nowMs),
    );
    controllerState = evalRes.nextState;

    if (!sim.shouldPublish()) {
      console.log(`[simulator] internet_drop active — running local failsafe (${controllerState.in_failsafe})`);
      return;
    }

    // Successful server round-trip
    controllerState = { ...controllerState, last_roundtrip_ms: nowMs, in_failsafe: false };

    const firmwareMode =
      controllerState.in_failsafe
        ? 'LOCAL_FAILSAFE'
        : currentControl.mode === 'MANUAL'
          ? 'MANUAL'
          : 'ONLINE_AUTO';

    const status: DeviceStatus = {
      last_heartbeat_ms: nowMs,
      firmware_mode: firmwareMode,
      fw_version: 'sim-0.1.0',
      config_version: currentConfig.version,
    };

    const relayState: RelayState = RelayStateSchema.parse({
      relays: evalRes.relays,
      reason: evalRes.reasons,
      changed_at_ms: controllerState.changed_at_ms,
      ack_command_id: controllerState.ack_command_id,
    });

    const writes: Array<PromiseLike<unknown>> = [
      set(ref(db, `devices/${ALLOWED_SIM_NODE_ID}/live_sensors`), frame),
      set(ref(db, `devices/${ALLOWED_SIM_NODE_ID}/status`), status),
      set(ref(db, `devices/${ALLOWED_SIM_NODE_ID}/relay_state`), relayState),
    ];

    for (const ev of evalRes.transitions) {
      writes.push(
        push(ref(db, `devices/${ALLOWED_SIM_NODE_ID}/events`), {
          ...ev,
          timestamp: nowMs,
          sensor_snapshot: frame,
        }),
      );
    }

    if (wasInFailsafe) {
      writes.push(
        push(ref(db, `devices/${ALLOWED_SIM_NODE_ID}/events`), {
          type: 'FAILSAFE_RECOVERY',
          timestamp: nowMs,
          relays: evalRes.relays,
        }),
      );
    }

    await Promise.all(writes);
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
