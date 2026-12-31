import admin from 'firebase-admin';

// Creates a read-only judge account (role: "viewer") with password from env.
// Never commit real credentials to git.
// Required env vars: JUDGE_EMAIL, JUDGE_PASSWORD

async function main() {
  const email = process.env.JUDGE_EMAIL;
  const password = process.env.JUDGE_PASSWORD;
  if (!email || !password) {
    throw new Error('Set JUDGE_EMAIL and JUDGE_PASSWORD environment variables before running.');
  }
  if (password.length < 8) {
    throw new Error('JUDGE_PASSWORD must be at least 8 characters.');
  }

  if (!admin.apps.length) {
    admin.initializeApp({
      databaseURL: process.env.FIREBASE_DATABASE_URL,
      projectId: process.env.FIREBASE_PROJECT_ID ?? 'jaldrishti-dev',
    });
  }

  let user;
  try {
    user = await admin.auth().getUserByEmail(email);
    await admin.auth().updateUser(user.uid, { password, displayName: 'Judge (Read-Only)' });
  } catch {
    user = await admin.auth().createUser({
      email,
      password,
      displayName: 'Judge (Read-Only)',
      emailVerified: true,
    });
  }

  await admin.auth().setCustomUserClaims(user.uid, { role: 'viewer' });
  await admin.firestore().doc(`users/${user.uid}`).set({
    displayName: 'Judge (Read-Only)',
    role: 'viewer',
  });

  console.log(`Read-only judge account ready: ${email} (uid=${user.uid}, role=viewer)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
