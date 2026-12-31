import {
  addDoc,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import { ref, set, type Database } from 'firebase/database';
import {
  AlertSchema,
  AuditEntrySchema,
  calculateDailyTanKg,
  calculateDeltaTanMgL,
  ControlSchema,
  FeedLogSchema,
  SpeciesProfileSchema,
  validateSpeciesProfileBounds,
  type Alert,
  type AuditEntry,
  type Control,
  type FeedLog,
  type SpeciesProfile,
} from '@jaldrishti/core';
import type { CalibrationEntry, ValidationEntry } from '../validation.js';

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

export interface AlertRecord extends Alert {
  id: string;
}

export interface AuditRecord extends AuditEntry {
  id: string;
}

export function subscribeAlerts(
  firestore: Firestore,
  nodeId: string,
  onData: (alerts: AlertRecord[]) => void,
  onError: (err: Error) => void,
  maxCount = 50,
): Unsubscribe {
  const q = query(
    collection(firestore, `devices/${nodeId}/alerts`),
    orderBy('timestamp', 'desc'),
    limit(maxCount),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: AlertRecord[] = [];
      for (const d of snapshot.docs) {
        const parsed = AlertSchema.safeParse(d.data());
        if (parsed.success) {
          list.push({ id: d.id, ...parsed.data });
        }
      }
      onData(list);
    },
    (err) => onError(err),
  );
}

export async function acknowledgeAlert(
  firestore: Firestore,
  nodeId: string,
  alertId: string,
): Promise<void> {
  await updateDoc(doc(firestore, `devices/${nodeId}/alerts`, alertId), {
    acknowledged: true,
    acknowledged_at: Date.now(),
  });
}

export function subscribeActionAudit(
  firestore: Firestore,
  nodeId: string,
  onData: (entries: AuditRecord[]) => void,
  onError: (err: Error) => void,
  maxCount = 100,
): Unsubscribe {
  const q = query(
    collection(firestore, `devices/${nodeId}/action_audit`),
    orderBy('timestamp', 'desc'),
    limit(maxCount),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: AuditRecord[] = [];
      for (const d of snapshot.docs) {
        const parsed = AuditEntrySchema.safeParse(d.data());
        if (parsed.success) {
          list.push({ id: d.id, ...parsed.data });
        }
      }
      onData(list);
    },
    (err) => onError(err),
  );
}

export function subscribePilotValidations(
  firestore: Firestore,
  nodeId: string,
  onData: (entries: ValidationEntry[]) => void,
  onError: (err: Error) => void,
  maxCount = 100,
): Unsubscribe {
  const q = query(
    collection(firestore, `devices/${nodeId}/pilot_validations`),
    orderBy('timestamp', 'desc'),
    limit(maxCount),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ValidationEntry, 'id'>),
      }));
      onData(list);
    },
    (err) => onError(err),
  );
}

export async function savePilotValidation(
  firestore: Firestore,
  nodeId: string,
  entry: Omit<ValidationEntry, 'id'>,
): Promise<void> {
  await addDoc(collection(firestore, `devices/${nodeId}/pilot_validations`), entry);
}

export function subscribeCalibrations(
  firestore: Firestore,
  nodeId: string,
  onData: (entries: CalibrationEntry[]) => void,
  onError: (err: Error) => void,
  maxCount = 100,
): Unsubscribe {
  const q = query(
    collection(firestore, `devices/${nodeId}/calibrations`),
    orderBy('timestamp', 'desc'),
    limit(maxCount),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CalibrationEntry, 'id'>),
      }));
      onData(list);
    },
    (err) => onError(err),
  );
}

export async function saveCalibration(
  firestore: Firestore,
  nodeId: string,
  entry: Omit<CalibrationEntry, 'id'>,
): Promise<void> {
  await addDoc(collection(firestore, `devices/${nodeId}/calibrations`), entry);
}
