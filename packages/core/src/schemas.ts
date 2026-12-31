import { z } from 'zod';

// --- Primitives & Enums ---

export const EpochMsSchema = z.number().int().nonnegative();
export const DurationSSchema = z.number().nonnegative();
export const RelayBitSchema = z.union([z.literal(0), z.literal(1)]);
export const DataSourceSchema = z.enum(['real', 'simulated']);
export const NodeModeSchema = z.enum(['tank', 'river']);
export const NodeIdSchema = z.enum(['tank_1', 'sim_tank', 'river_demo']);
export const FirmwareModeSchema = z.enum(['ONLINE_AUTO', 'MANUAL', 'LOCAL_FAILSAFE']);
export const ControlModeSchema = z.enum(['AUTO', 'MANUAL']);
export const RelayKeySchema = z.enum(['heater', 'air_pump', 'filter_pump', 'grow_light']);
export const RiskLevelSchema = z.enum(['safe', 'caution', 'danger', 'lethal', 'unknown']);
export const AuditSourceSchema = z.enum([
  'AUTO_RULE',
  'AUTO_ML',
  'MANUAL',
  'FEED_TIMER',
  'FAILSAFE',
]);
export const AlertSeveritySchema = z.enum(['caution', 'danger', 'critical', 'probe_fault']);
export const UserRoleSchema = z.enum(['viewer', 'operator', 'admin', 'device']);

// --- CONTRACT Section 2: SensorFrame ---

export const SensorFrameSchema = z.object({
  temp_c: z.number().finite().nullable(),
  do_mg_l: z.number().finite().nullable(),
  ph: z.number().finite().nullable(),
  tds_ppm: z.number().finite().nullable(),
  turbidity_pct: z.number().finite().min(0).max(100).nullable().optional(),
  do_sensor_fitted: z.boolean().optional(),
  temp_smoothed: z.number().finite().nullable(),
  do_smoothed: z.number().finite().nullable(),
  ph_smoothed: z.number().finite().nullable(),
  updated_at_ms: EpochMsSchema,
  source: DataSourceSchema,
});

// --- CONTRACT Section 3: RelayMap ---

export const RelayMapSchema = z.object({
  heater: RelayBitSchema,
  air_pump: RelayBitSchema,
  filter_pump: RelayBitSchema,
  grow_light: RelayBitSchema,
});

// --- CONTRACT Section 6: SpeciesProfile & Thresholds ---

export const ThresholdsSchema = z.object({
  temp_min: z.number().finite(),
  temp_max: z.number().finite(),
  temp_hyst: z.number().finite().positive(),
  ph_min: z.number().finite().min(0).max(14),
  ph_max: z.number().finite().min(0).max(14),
  do_min: z.number().finite().nonnegative(),
  do_ideal_max: z.number().finite().nonnegative(),
  do_crit: z.number().finite().nonnegative(),
  do_hyst: z.number().finite().positive(),
  tds_max: z.number().finite().nonnegative(),
  nh3_caution: z.number().finite().nonnegative(),
  nh3_max: z.number().finite().nonnegative(),
  nh3_lethal: z.number().finite().nonnegative(),
});

export const SpeciesProfileSchema = ThresholdsSchema.extend({
  id: z.string().min(1),
  name: z.string().min(1),
  notes: z.string(),
  confirmed: z.boolean(),
});

// --- CONTRACT Section 4: DeviceStatus, Control, RelayState ---

export const DeviceStatusSchema = z.object({
  last_heartbeat_ms: EpochMsSchema,
  firmware_mode: FirmwareModeSchema,
  fw_version: z.string().min(1),
  config_version: z.number().int().nonnegative(),
});

export const ManualControlSchema = z
  .object({
    relays: RelayMapSchema,
    command_id: z.string().min(1),
    issued_at_ms: EpochMsSchema,
    expires_at_ms: EpochMsSchema,
  })
  .refine((m) => m.expires_at_ms >= m.issued_at_ms, {
    message: 'expires_at_ms must be >= issued_at_ms',
  })
  .refine((m) => m.expires_at_ms - m.issued_at_ms <= 600_000, {
    message: 'manual override duration cannot exceed 600 s',
  });

export const FeedCommandSchema = z.object({
  command_id: z.string().min(1),
  issued_at_ms: EpochMsSchema,
  pause_s: DurationSSchema.max(900),
  aeration_s: DurationSSchema,
});

export const ControlSchema = z.object({
  mode: ControlModeSchema,
  manual: ManualControlSchema.optional(),
  feed: FeedCommandSchema.optional(),
});

export const RelayReasonSchema = z.object({
  code: z.string().min(1),
  text: z.string(),
});

export const RelayStateSchema = z.object({
  relays: RelayMapSchema,
  reason: z.object({
    heater: RelayReasonSchema,
    air_pump: RelayReasonSchema,
    filter_pump: RelayReasonSchema,
    grow_light: RelayReasonSchema,
  }),
  changed_at_ms: z.object({
    heater: EpochMsSchema,
    air_pump: EpochMsSchema,
    filter_pump: EpochMsSchema,
    grow_light: EpochMsSchema,
  }),
  ack_command_id: z.string().nullable(),
});

// --- CONTRACT Section 4: MlLatest ---

export const MlLatestSchema = z.object({
  computed_at_ms: EpochMsSchema,
  valid_until_ms: EpochMsSchema,
  tan_est_mg_l: z.number().finite().nonnegative().nullable(),
  f_nh3: z.number().finite().min(0).max(1).nullable(),
  nh3_mg_l: z.number().finite().nonnegative().nullable(),
  risk_level: RiskLevelSchema,
  do_forecast_1h: z.number().finite().nullable(),
  do_forecast_3h: z.number().finite().nullable(),
  temp_forecast_1h: z.number().finite().nullable(),
  forecast_alert: z.boolean(),
  forecast_message: z.string(),
  anomaly_flag: z.boolean(),
  anomaly_sensor: z.enum(['temp_c', 'do_mg_l', 'ph', 'tds_ppm']).nullable(),
  anomaly_reason: z.string(),
  ml_actions: z.object({
    heater: RelayBitSchema,
    air_pump: RelayBitSchema,
  }),
  model_version: z.string().min(1),
});

// --- CONTRACT Section 5: FeedLog, AuditEntry, Alert ---

export const FeedLogSchema = z.object({
  timestamp: EpochMsSchema,
  feed_grams: z.number().finite().positive(),
  protein_pct: z.number().finite().min(0).max(100),
  tank_volume_l: z.number().finite().positive(),
  daily_tan_kg_contrib: z.number().finite().nonnegative(),
  delta_tan_mg_l: z.number().finite().nonnegative(),
  notes: z.string(),
  command_id: z.string().min(1).nullable(),
  created_by: z.string().min(1),
});

export const AuditEntrySchema = z.object({
  timestamp: EpochMsSchema,
  relay: RelayKeySchema,
  prev_state: RelayBitSchema,
  new_state: RelayBitSchema,
  source: AuditSourceSchema,
  reason_code: z.string().min(1),
  reason: z.string(),
  cooldown_overridden: z.boolean(),
  sensor_snapshot: SensorFrameSchema.partial(),
});

export const AlertSchema = z.object({
  timestamp: EpochMsSchema,
  severity: AlertSeveritySchema,
  parameter: z.string().min(1),
  current_value: z.number().finite().nullable(),
  ideal_range: z.string(),
  deviation_text: z.string(),
  message: z.string(),
  channels_sent: z.array(z.string()),
  acknowledged: z.boolean(),
  acknowledged_at: EpochMsSchema.nullable(),
  dedup_key: z.string().min(1),
});

// --- Rule Engine I/O types (no rule engine implementation in Stage 1) ---

export const CooldownsSchema = z.object({
  heater_min_s: DurationSSchema,
  air_pump_min_s: DurationSSchema,
  ml_latch_min_s: DurationSSchema,
  heater_guard_s: DurationSSchema,
});

export const SchedulesSchema = z.object({
  grow_light_on: z.string().regex(/^\d{2}:\d{2}$/),
  grow_light_off: z.string().regex(/^\d{2}:\d{2}$/),
  feed_pause_s: DurationSSchema.max(900),
  post_feed_aeration_s: DurationSSchema,
});

export const ActiveConfigSchema = z.object({
  version: z.number().int().nonnegative(),
  species_id: z.string().min(1),
  thresholds: ThresholdsSchema,
  cooldowns: CooldownsSchema,
  schedules: SchedulesSchema,
});

export interface RelayDecision {
  state: 0 | 1;
  source: z.infer<typeof AuditSourceSchema>;
  reason_code: string;
  reason: string;
  cooldown_overridden: boolean;
}

export interface RuleEngineInput {
  now_ms: number;
  sensors: z.infer<typeof SensorFrameSchema>;
  config: z.infer<typeof ActiveConfigSchema>;
  current_state: z.infer<typeof RelayStateSchema>;
  control: z.infer<typeof ControlSchema>;
  status: z.infer<typeof DeviceStatusSchema>;
  ml: z.infer<typeof MlLatestSchema> | null;
  feed_pause_until_ms: number;
  post_feed_aeration_until_ms: number;
  clock_valid: boolean;
  local_hour_ist: number | null;
  local_minute_ist: number | null;
}

export interface RuleEngineOutput {
  relays: z.infer<typeof RelayMapSchema>;
  decisions: Record<z.infer<typeof RelayKeySchema>, RelayDecision>;
  alerts_to_emit: Array<Omit<z.infer<typeof AlertSchema>, 'acknowledged' | 'acknowledged_at'>>;
}

// --- Exported TypeScript Types ---

export type SensorFrame = z.infer<typeof SensorFrameSchema>;
export type RelayMap = z.infer<typeof RelayMapSchema>;
export type Thresholds = z.infer<typeof ThresholdsSchema>;
export type SpeciesProfile = z.infer<typeof SpeciesProfileSchema>;
export type DeviceStatus = z.infer<typeof DeviceStatusSchema>;
export type Control = z.infer<typeof ControlSchema>;
export type RelayState = z.infer<typeof RelayStateSchema>;
export type MlLatest = z.infer<typeof MlLatestSchema>;
export type FeedLog = z.infer<typeof FeedLogSchema>;
export type AuditEntry = z.infer<typeof AuditEntrySchema>;
export type Alert = z.infer<typeof AlertSchema>;
export type ActiveConfig = z.infer<typeof ActiveConfigSchema>;
export type RiskLevel = z.infer<typeof RiskLevelSchema>;
export type RelayKey = z.infer<typeof RelayKeySchema>;
export type AuditSource = z.infer<typeof AuditSourceSchema>;
export type AlertSeverity = z.infer<typeof AlertSeveritySchema>;
export type DataSource = z.infer<typeof DataSourceSchema>;
export type FirmwareMode = z.infer<typeof FirmwareModeSchema>;
export type ControlMode = z.infer<typeof ControlModeSchema>;
export type UserRole = z.infer<typeof UserRoleSchema>;
