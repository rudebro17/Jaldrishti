import {
  onValue,
  ref,
  set,
  update,
  type Database,
  type Unsubscribe,
} from 'firebase/database';
import {
  ActiveConfigSchema,
  ControlSchema,
  DeviceStatusSchema,
  MlLatestSchema,
  RelayStateSchema,
  SensorFrameSchema,
  type ActiveConfig,
  type Control,
  type DeviceStatus,
  type MlLatest,
  type RelayState,
  type SensorFrame,
  type SpeciesProfile,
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

export function subscribeServerTimeOffset(
  db: Database,
  onOffset: (offsetMs: number) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  return onValue(
    ref(db, '.info/serverTimeOffset'),
    (snapshot) => {
      const val = snapshot.val();
      onOffset(typeof val === 'number' && Number.isFinite(val) ? val : 0);
    },
    (error) => onError?.(error),
  );
}

export function subscribeActiveConfig(
  db: Database,
  nodeId: string,
  onData: (data: ActiveConfig | null) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  return subscribeValidated(
    db,
    `devices/${nodeId}/active_config`,
    ActiveConfigSchema,
    onData,
    onError,
  );
}

export function subscribeControl(
  db: Database,
  nodeId: string,
  onData: (data: Control | null) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  return subscribeValidated(db, `devices/${nodeId}/control`, ControlSchema, onData, onError);
}

export async function updateGrowLightSchedule(
  db: Database,
  nodeId: string,
  currentConfig: ActiveConfig,
  growLightOn: string,
  growLightOff: string,
): Promise<ActiveConfig> {
  const nextConfig: ActiveConfig = {
    ...currentConfig,
    version: currentConfig.version + 1,
    schedules: {
      ...currentConfig.schedules,
      grow_light_on: growLightOn,
      grow_light_off: growLightOff,
    },
  };
  const validated = ActiveConfigSchema.parse(nextConfig);
  await set(ref(db, `devices/${nodeId}/active_config`), validated);
  return validated;
}

export async function switchNodeSpecies(
  db: Database,
  nodeId: string,
  species: SpeciesProfile,
  currentConfig: ActiveConfig | null,
): Promise<ActiveConfig> {
  const nextVersion = (currentConfig?.version ?? 0) + 1;
  const nextConfig: ActiveConfig = {
    version: nextVersion,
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
    cooldowns: currentConfig?.cooldowns ?? {
      heater_min_s: 300,
      air_pump_min_s: 300,
      ml_latch_min_s: 900,
      heater_guard_s: 1800,
    },
    schedules: currentConfig?.schedules ?? {
      grow_light_on: '06:00',
      grow_light_off: '18:00',
      feed_pause_s: 900,
      post_feed_aeration_s: 2700,
    },
  };

  const validated = ActiveConfigSchema.parse(nextConfig);
  await update(ref(db, `devices/${nodeId}`), {
    'meta/active_species': species.id,
    active_config: validated,
  });
  return validated;
}
