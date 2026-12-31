import { spawn } from 'node:child_process';

// One-command local dev stack helper: starts Firebase emulators, seeds data, and runs simulator.
// Requires Firebase CLI + Java installed on PATH.

function run(cmd, args, env = {}) {
  return spawn(cmd, args, {
    stdio: 'inherit',
    shell: true,
    env: {
      ...process.env,
      FIREBASE_USE_EMULATORS: 'true',
      FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
      FIREBASE_DATABASE_EMULATOR_HOST: '127.0.0.1:9000',
      FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
      FIREBASE_DATABASE_URL: 'http://127.0.0.1:9000?ns=jaldrishti-dev-default-rtdb',
      FIREBASE_PROJECT_ID: 'jaldrishti-dev',
      ...env,
    },
  });
}

console.log('[dev-stack] Starting Firebase emulators (auth, database, firestore)...');
const emu = run('firebase', ['emulators:start', '--only', 'auth,database,firestore']);

setTimeout(() => {
  console.log('[dev-stack] Running seed script...');
  const seed = run('node', ['firebase/scripts/seed.mjs']);
  seed.on('exit', (code) => {
    if (code !== 0) {
      console.error(`[dev-stack] Seed exited with code ${code}`);
      return;
    }
    console.log('[dev-stack] Starting simulator (set SIM_DEVICE_EMAIL and SIM_DEVICE_PASSWORD)...');
    if (process.env.SIM_DEVICE_EMAIL && process.env.SIM_DEVICE_PASSWORD) {
      run('npm', ['start', '-w', '@jaldrishti/simulator']);
    } else {
      console.log(
        '[dev-stack] Skipping live simulator start: SIM_DEVICE_EMAIL / SIM_DEVICE_PASSWORD not set.',
      );
    }
  });
}, 8000);

process.on('SIGINT', () => {
  emu.kill('SIGINT');
  process.exit(0);
});
