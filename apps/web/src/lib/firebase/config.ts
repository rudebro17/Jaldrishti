// Stage 3: Typed Firebase client configuration.
// Never embed service account keys or admin credentials here.
import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import { connectDatabaseEmulator, getDatabase, type Database } from 'firebase/database';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';

export interface FirebaseEnvConfig {
  apiKey: string;
  authDomain: string;
  databaseURL: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export function readFirebaseEnv(): FirebaseEnvConfig | null {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY as string | undefined;
  const databaseURL = import.meta.env.VITE_FIREBASE_DATABASE_URL as string | undefined;
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined;

  if (!apiKey || !databaseURL || !projectId) {
    return null;
  }

  return {
    apiKey,
    authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string) ?? '',
    databaseURL,
    projectId,
    storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string) ?? '',
    messagingSenderId: (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string) ?? '',
    appId: (import.meta.env.VITE_FIREBASE_APP_ID as string) ?? '',
  };
}

let cachedApp: FirebaseApp | null = null;
let emulatorsConnected = false;

export interface FirebaseServices {
  app: FirebaseApp;
  auth: Auth;
  db: Database;
  firestore: Firestore;
}

export function getFirebaseServices(): FirebaseServices | null {
  const cfg = readFirebaseEnv();
  if (!cfg) return null;

  if (!cachedApp) {
    cachedApp = getApps()[0] ?? initializeApp(cfg);
  }

  const auth = getAuth(cachedApp);
  const db = getDatabase(cachedApp);
  const firestore = getFirestore(cachedApp);

  const useEmulators = import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true';
  if (useEmulators && !emulatorsConnected) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectDatabaseEmulator(db, '127.0.0.1', 9000);
    connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
    emulatorsConnected = true;
  }

  return { app: cachedApp, auth, db, firestore };
}
