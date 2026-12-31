import admin from 'firebase-admin';

// Usage:
//   node firebase/scripts/set-claims.mjs <email> <viewer|operator|admin|device> [node_id]
// Requires GOOGLE_APPLICATION_CREDENTIALS or Firebase emulator env vars.

const VALID_ROLES = new Set(['viewer', 'operator', 'admin', 'device']);

async function main() {
  const [, , email, role, nodeId] = process.argv;
  if (!email || !role || !VALID_ROLES.has(role)) {
    throw new Error('Usage: node set-claims.mjs <email> <viewer|operator|admin|device> [node_id]');
  }
  if (role === 'device' && !nodeId) {
    throw new Error('Device role requires a node_id argument (e.g. sim_tank).');
  }

  if (!admin.apps.length) {
    admin.initializeApp({
      databaseURL: process.env.FIREBASE_DATABASE_URL,
      projectId: process.env.FIREBASE_PROJECT_ID ?? 'jaldrishti-dev',
    });
  }

  const user = await admin.auth().getUserByEmail(email);
  const claims = role === 'device' ? { role, node_id: nodeId } : { role };
  await admin.auth().setCustomUserClaims(user.uid, claims);
  console.log(`Updated custom claims for ${email} (uid=${user.uid}):`, claims);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
