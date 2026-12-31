// Run via: npm run test:rules
// Requires Java + Firebase CLI emulators (database & firestore).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { ref, get, set } from 'firebase/database';
import { doc, getDoc, setDoc } from 'firebase/firestore';

const repoRoot = resolve(import.meta.dirname, '../..');
let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'jaldrishti-rules-test',
    database: {
      rules: readFileSync(resolve(repoRoot, 'database.rules.json'), 'utf8'),
    },
    firestore: {
      rules: readFileSync(resolve(repoRoot, 'firestore.rules'), 'utf8'),
    },
  });
});

beforeEach(async () => {
  await testEnv.clearDatabase();
  await testEnv.clearFirestore();
});

afterAll(async () => {
  await testEnv.cleanup();
});

describe('RTDB security rules (CONTRACT section 10)', () => {
  it('denies anonymous reads and writes', async () => {
    const anonDb = testEnv.unauthenticatedContext().database();
    await assertFails(get(ref(anonDb, 'devices/sim_tank/live_sensors')));
    await assertFails(
      set(ref(anonDb, 'devices/sim_tank/live_sensors'), {
        updated_at_ms: 1000,
        source: 'simulated',
      }),
    );
  });

  it('allows viewer to read but denies all writes', async () => {
    const viewerDb = testEnv.authenticatedContext('viewer-1', { role: 'viewer' }).database();
    await assertSucceeds(get(ref(viewerDb, 'devices/sim_tank/live_sensors')));
    await assertFails(
      set(ref(viewerDb, 'devices/sim_tank/control'), { mode: 'AUTO' }),
    );
    await assertFails(set(ref(viewerDb, 'devices/sim_tank/meta/active_species'), 'rohu_catla'));
    await assertFails(set(ref(viewerDb, 'devices/sim_tank/active_config'), { version: 2 }));
    await assertFails(
      set(ref(viewerDb, 'sim_control/sim_tank'), {
        scenario: 'do_crash',
        speed: 1,
        updated_at_ms: 1000,
        updated_by: 'viewer-1',
      }),
    );
  });

  it('allows operator to write control & sim_control/sim_tank, denies relay_state & ml_latest', async () => {
    const opDb = testEnv.authenticatedContext('op-1', { role: 'operator' }).database();
    await assertSucceeds(
      set(ref(opDb, 'devices/sim_tank/control'), {
        mode: 'MANUAL',
        manual: {
          relays: { heater: 0, air_pump: 1, filter_pump: 1, grow_light: 0 },
          command_id: 'cmd-1',
          issued_at_ms: 1000,
          expires_at_ms: 601000,
        },
      }),
    );
    await assertSucceeds(
      set(ref(opDb, 'sim_control/sim_tank'), {
        scenario: 'do_crash',
        speed: 1,
        updated_at_ms: 1000,
        updated_by: 'op-1',
      }),
    );
    await assertFails(
      set(ref(opDb, 'devices/sim_tank/relay_state'), {
        relays: { heater: 0, air_pump: 1, filter_pump: 1, grow_light: 0 },
        reason: {},
        changed_at_ms: {},
      }),
    );
    await assertFails(set(ref(opDb, 'devices/sim_tank/ml_latest'), { risk_level: 'safe' }));
  });

  it('allows device to write ONLY its own node status/live_sensors/relay_state/events', async () => {
    const devDb = testEnv
      .authenticatedContext('dev-sim', { role: 'device', node_id: 'sim_tank' })
      .database();
    await assertSucceeds(
      set(ref(devDb, 'devices/sim_tank/live_sensors'), {
        updated_at_ms: 1000,
        source: 'simulated',
      }),
    );
    await assertSucceeds(
      set(ref(devDb, 'devices/sim_tank/status'), {
        last_heartbeat_ms: 1000,
        firmware_mode: 'ONLINE_AUTO',
        fw_version: 'sim-0.1.0',
        config_version: 1,
      }),
    );
    await assertFails(
      set(ref(devDb, 'devices/tank_1/live_sensors'), {
        updated_at_ms: 1000,
        source: 'real',
      }),
    );
    await assertFails(set(ref(devDb, 'devices/sim_tank/ml_latest'), { risk_level: 'safe' }));
  });

  it('allows admin to write meta, denies admin writing relay_state & sim_control', async () => {
    const adminDb = testEnv.authenticatedContext('admin-1', { role: 'admin' }).database();
    await assertSucceeds(
      set(ref(adminDb, 'devices/tank_1/meta'), {
        name: 'Tank 1',
        mode: 'tank',
        tank_volume_l: 500,
        active_species: 'tilapia',
        data_source: 'real',
      }),
    );
    await assertFails(
      set(ref(adminDb, 'devices/tank_1/relay_state'), {
        relays: { heater: 0, air_pump: 1, filter_pump: 1, grow_light: 0 },
        reason: {},
        changed_at_ms: {},
      }),
    );
    await assertFails(
      set(ref(adminDb, 'sim_control/sim_tank'), {
        scenario: 'normal',
        speed: 1,
        updated_at_ms: 1000,
        updated_by: 'admin-1',
      }),
    );
  });
});

describe('Firestore security rules (CONTRACT section 10)', () => {
  it('denies client writes to telemetry_days and action_audit for all roles', async () => {
    const adminFs = testEnv.authenticatedContext('admin-1', { role: 'admin' }).firestore();
    await assertFails(
      setDoc(doc(adminFs, 'devices/sim_tank/telemetry_days/2026-12-31'), { points: [] }),
    );
    await assertFails(
      setDoc(doc(adminFs, 'devices/sim_tank/action_audit/a1'), { relay: 'air_pump' }),
    );
  });

  it('allows reader to read species_profiles and denies non-admin writes', async () => {
    const viewerFs = testEnv.authenticatedContext('viewer-1', { role: 'viewer' }).firestore();
    const adminFs = testEnv.authenticatedContext('admin-1', { role: 'admin' }).firestore();

    await assertSucceeds(getDoc(doc(viewerFs, 'species_profiles/tilapia')));
    await assertFails(setDoc(doc(viewerFs, 'species_profiles/tilapia'), { name: 'Nope' }));
    await assertSucceeds(setDoc(doc(adminFs, 'species_profiles/tilapia'), { name: 'Tilapia' }));
  });
});
