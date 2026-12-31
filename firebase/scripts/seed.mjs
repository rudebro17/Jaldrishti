import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import admin from 'firebase-admin';

const repoRoot = resolve(import.meta.dirname, '../..');
const speciesList = JSON.parse(readFileSync(resolve(repoRoot, 'shared/species.json'), 'utf8'));

function buildDefaultConfig(species) {
  return {
    version: 1,
    species_id: species.id,
    thresholds: {
      temp_min: species.temp_min,
      temp_max: species.temp_max,
      temp_hyst: species.temp_hyst,
      ph_min: species.ph_min,
      ph_max: species.ph_max,
      do_min: species.do_min,
      do_ideal_max: species.do_ideal_max,
      do_crit: species.do_crit,
      do_hyst: species.do_hyst,
      tds_max: species.tds_max,
      nh3_caution: species.nh3_caution,
      nh3_max: species.nh3_max,
      nh3_lethal: species.nh3_lethal,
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
}

async function main() {
  if (!admin.apps.length) {
    admin.initializeApp({
      databaseURL: process.env.FIREBASE_DATABASE_URL ?? 'http://127.0.0.1:9000?ns=jaldrishti-dev-default-rtdb',
      projectId: process.env.FIREBASE_PROJECT_ID ?? 'jaldrishti-dev',
    });
  }

  const db = admin.firestore();
  const rtdb = admin.database();

  // 1. Seed Firestore species_profiles
  for (const species of speciesList) {
    await db.doc(`species_profiles/${species.id}`).set(species);
  }
  console.log(`Seeded ${speciesList.length} species_profiles in Firestore.`);

  // 2. Seed RTDB nodes: sim_tank, tank_1, river_demo
  const tilapia = speciesList.find((s) => s.id === 'tilapia') ?? speciesList[0];
  const defaultConfig = buildDefaultConfig(tilapia);

  const nodes = {
    sim_tank: {
      meta: {
        name: 'Virtual Simulator Tank',
        mode: 'tank',
        location: 'Software Emulator',
        tank_volume_l: 500,
        active_species: tilapia.id,
        tds_baseline_ppm: 320,
        data_source: 'simulated',
      },
      active_config: defaultConfig,
    },
    tank_1: {
      meta: {
        name: 'MNIT Aquaponics Tank 1',
        mode: 'tank',
        location: 'Jaipur Lab',
        tank_volume_l: 500,
        active_species: tilapia.id,
        tds_baseline_ppm: 320,
        data_source: 'real',
      },
      active_config: defaultConfig,
    },
    river_demo: {
      meta: {
        name: 'River Demo Node (Preview)',
        mode: 'river',
        location: 'Preview Stretch',
        tank_volume_l: 0,
        active_species: tilapia.id,
        tds_baseline_ppm: 250,
        data_source: 'simulated',
      },
      active_config: defaultConfig,
    },
  };

  for (const [nodeId, data] of Object.entries(nodes)) {
    await rtdb.ref(`devices/${nodeId}/meta`).set(data.meta);
    await rtdb.ref(`devices/${nodeId}/active_config`).set(data.active_config);
  }
  console.log('Seeded RTDB devices: sim_tank, tank_1, river_demo.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
