import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import { ref, set, type Database } from 'firebase/database';
import {
  calculateDailyTanKg,
  calculateDeltaTanMgL,
  ControlSchema,
  FeedLogSchema,
  SpeciesProfileSchema,
  validateSpeciesProfileBounds,
  type Control,
  type FeedLog,
  type SpeciesProfile,
} from '@jaldrishti/core';

export function subscribeSpeciesProfiles(
  firestore: Firestore,
  onData: (profiles: SpeciesProfile[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  return onSnapshot(
    collection(firestore, 'species_profiles'),
    (snapshot) => {
      const list: SpeciesProfile[] = [];
      for (const d of snapshot.docs) {
        const parsed = SpeciesProfileSchema.safeParse({ id: d.id, ...d.data() });
        if (parsed.success) {
          list.push(parsed.data);
        }
      }
      onData(list);
    },
    (err) => onError(err),
  );
}

export async function saveCustomSpeciesProfile(
  firestore: Firestore,
  profile: SpeciesProfile,
): Promise<SpeciesProfile> {
  const parsed = SpeciesProfileSchema.parse(profile);
  const boundErrors = validateSpeciesProfileBounds(parsed);
  if (boundErrors.length > 0) {
    throw new Error(boundErrors.join('; '));
  }
  await setDoc(doc(firestore, 'species_profiles', parsed.id), parsed);
  return parsed;
}

export function subscribeFeedLogs(
  firestore: Firestore,
  nodeId: string,
  onData: (logs: FeedLog[]) => void,
  onError: (err: Error) => void,
  maxCount = 50,
): Unsubscribe {
  const q = query(
    collection(firestore, `devices/${nodeId}/feed_logs`),
    orderBy('timestamp', 'desc'),
    limit(maxCount),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: FeedLog[] = [];
      for (const d of snapshot.docs) {
        const parsed = FeedLogSchema.safeParse(d.data());
        if (parsed.success) {
          list.push(parsed.data);
        }
      }
      onData(list);
    },
    (err) => onError(err),
  );
}

export interface LogFeedParams {
  nodeId: string;
  feedGrams: number;
  proteinPct: number;
  tankVolumeL: number;
  notes: string;
  commandId: string;
  createdBy: string;
  actuate: boolean;
  currentControl?: Control | null;
}

/**
 * Idempotently logs a feed event using commandId as the Firestore document ID
 * so retries/double-clicks cannot duplicate. When actuate=true ("Log and protect"),
 * also writes control.feed with the same commandId.
 */
export async function logFeedEvent(
  firestore: Firestore,
  rtdb: Database | null,
  params: LogFeedParams,
): Promise<FeedLog> {
  const nowMs = Date.now();
  const dailyTanKg = calculateDailyTanKg(params.feedGrams, params.proteinPct);
  const deltaTanMgL = calculateDeltaTanMgL(
    params.feedGrams,
    params.proteinPct,
    params.tankVolumeL,
  );

  const entry: FeedLog = FeedLogSchema.parse({
    timestamp: nowMs,
    feed_grams: params.feedGrams,
    protein_pct: params.proteinPct,
    tank_volume_l: params.tankVolumeL,
    daily_tan_kg_contrib: dailyTanKg,
    delta_tan_mg_l: deltaTanMgL,
    notes: params.notes.trim(),
    command_id: params.actuate ? params.commandId : null,
    created_by: params.createdBy,
  });

  await setDoc(doc(firestore, `devices/${params.nodeId}/feed_logs`, params.commandId), entry);

  if (params.actuate) {
    if (!rtdb) {
      throw new Error('RTDB unavailable to send feed protection command.');
    }
    const nextControl: Control = ControlSchema.parse({
      mode: params.currentControl?.mode ?? 'AUTO',
      manual: params.currentControl?.manual,
      feed: {
        command_id: params.commandId,
        issued_at_ms: nowMs,
        pause_s: 900,
        aeration_s: 2700,
      },
    });
    await set(ref(rtdb, `devices/${params.nodeId}/control`), nextControl);
  }

  return entry;
}
