import {
  onValue,
  ref,
  set,
  type Database,
  type Unsubscribe,
} from 'firebase/database';
import {
  ControlSchema,
  DeviceStatusSchema,
  MlLatestSchema,
  RelayStateSchema,
  SensorFrameSchema,
  type Control,
  type DeviceStatus,
  type MlLatest,
  type RelayState,
  type SensorFrame,
} from '@jaldrishti/core';
import { z } from 'zod';

export const SimControlSchema = z.object({
  scenario: z.enum([
    'normal',
    'do_fall',
    'do_crash',
    'post_feed',
    'temp_low',
    'temp_high',
    'probe_fault',
    'recovery',
    'internet_drop',
  ]),
  speed: z.number().finite().positive().max(20),
  updated_at_ms: z.number().int().nonnegative(),
  updated_by: z.string().min(1),
});

export type SimControl = z.infer<typeof SimControlSchema>;

function subscribeValidated<T>(
  db: Database,
  path: string,
  schema: z.ZodType<T>,
  onData: (data: T | null) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  return onValue(
    ref(db, path),
    (snapshot) => {
      const raw = snapshot.val();
      if (raw === null || raw === undefined) {
        onData(null);
        return;
      }
      const parsed = schema.safeParse(raw);
      if (!parsed.success) {
        onError(new Error(`Invalid payload at ${path}: ${parsed.error.message}`));
        return;
      }
      onData(parsed.data);
    },
    (error) => onError(error),
  );
}

export function subscribeSensorFrame(
  db: Database,
  nodeId: string,
  onData: (data: SensorFrame | null) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  return subscribeValidated(db, `devices/${nodeId}/live_sensors`, SensorFrameSchema, onData, onError);
}

export function subscribeDeviceStatus(
  db: Database,
  nodeId: string,
  onData: (data: DeviceStatus | null) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  return subscribeValidated(db, `devices/${nodeId}/status`, DeviceStatusSchema, onData, onError);
}

export function subscribeRelayState(
  db: Database,
  nodeId: string,
  onData: (data: RelayState | null) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  return subscribeValidated(db, `devices/${nodeId}/relay_state`, RelayStateSchema, onData, onError);
}

export function subscribeMlLatest(
  db: Database,
  nodeId: string,
  onData: (data: MlLatest | null) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  return subscribeValidated(db, `devices/${nodeId}/ml_latest`, MlLatestSchema, onData, onError);
}

export async function writeControl(
  db: Database,
  nodeId: string,
  control: Control,
): Promise<void> {
  const validated = ControlSchema.parse(control);
  await set(ref(db, `devices/${nodeId}/control`), validated);
}

export async function writeSimControl(db: Database, simControl: SimControl): Promise<void> {
  const validated = SimControlSchema.parse(simControl);
  await set(ref(db, 'sim_control/sim_tank'), validated);
}
