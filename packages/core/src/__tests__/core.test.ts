import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  calculateDailyTanKg,
  calculateDeltaTanMgL,
  calculateFNh3,
  calculateNh3MgL,
  calculatePKa,
  classifyNh3Risk,
  estimateAmmoniaFromFeed24h,
  getFallbackTanRetention,
  isValidDoMgL,
  isValidPh,
  isValidTdsPpm,
  isValidTempC,
  MovingAverage,
  sanitizeSensorValue,
  SensorFrameSchema,
  RelayMapSchema,
  SpeciesProfileSchema,
  DeviceStatusSchema,
  ControlSchema,
  RelayStateSchema,
  MlLatestSchema,
  FeedLogSchema,
  AuditEntrySchema,
  AlertSchema,
  ThresholdsSchema,
} from '../index.js';

interface ChemistryVectors {
  tolerance: number;
  f_nh3_vectors: Array<{
    label: string;
    temp_c: number;
    ph: number;
    expected_pka: number;
    expected_f_nh3: number;
  }>;
  tan_vectors: Array<{
    label: string;
    feed_grams: number;
    protein_pct: number;
    tank_volume_l: number;
    expected_daily_tan_kg: number;
    expected_delta_tan_mg_l: number;
  }>;
  retention_vectors: Array<{
    label: string;
    delta_tan_24h_mg_l: number;
    temp_c: number;
    ph: number;
    do_mg_l: number;
    expected_retention: number | null;
    expected_tan_est_mg_l: number | null;
    expected_nh3_est_mg_l: number | null;
  }>;
}

const repoRoot = resolve(import.meta.dirname, '../../../..');
const chemistryVectors = JSON.parse(
  readFileSync(resolve(repoRoot, 'shared/test-vectors/chemistry.json'), 'utf8'),
) as ChemistryVectors;
const speciesList = JSON.parse(
  readFileSync(resolve(repoRoot, 'shared/species.json'), 'utf8'),
) as unknown[];

describe('chemistry (CONTRACT section 7)', () => {
  it.each(chemistryVectors.f_nh3_vectors)(
    'matches shared vector for $label',
    ({ temp_c, ph, expected_pka, expected_f_nh3 }) => {
      const pka = calculatePKa(temp_c);
      const fNh3 = calculateFNh3(temp_c, ph);
      expect(Math.abs(pka - expected_pka)).toBeLessThanOrEqual(chemistryVectors.tolerance);
      expect(Math.abs(fNh3 - expected_f_nh3)).toBeLessThanOrEqual(chemistryVectors.tolerance);
    },
  );

  it.each(chemistryVectors.tan_vectors)(
    'matches shared TAN vector for $label',
    ({ feed_grams, protein_pct, tank_volume_l, expected_daily_tan_kg, expected_delta_tan_mg_l }) => {
      expect(calculateDailyTanKg(feed_grams, protein_pct)).toBeCloseTo(expected_daily_tan_kg, 10);
      expect(calculateDeltaTanMgL(feed_grams, protein_pct, tank_volume_l)).toBeCloseTo(
        expected_delta_tan_mg_l,
        10,
      );
    },
  );

  it.each(chemistryVectors.retention_vectors)(
    'matches shared retention vector for $label',
    ({
      delta_tan_24h_mg_l,
      temp_c,
      ph,
      do_mg_l,
      expected_retention,
      expected_tan_est_mg_l,
      expected_nh3_est_mg_l,
    }) => {
      const res = estimateAmmoniaFromFeed24h({
        deltaTan24hMgL: delta_tan_24h_mg_l,
        tempC: temp_c,
        ph,
        doMgL: do_mg_l,
        thresholds: { nh3_caution: 0.02, nh3_max: 0.05, nh3_lethal: 0.2 },
      });
      if (expected_retention === null) {
        expect(res.riskLevel).toBe('unknown');
        expect(res.tanEstMgL).toBeNull();
        expect(res.nh3EstMgL).toBeNull();
      } else {
        expect(res.retentionFactor).toBeCloseTo(expected_retention, 6);
        expect(res.tanEstMgL!).toBeCloseTo(expected_tan_est_mg_l!, 6);
        expect(res.nh3EstMgL!).toBeCloseTo(expected_nh3_est_mg_l!, 6);
      }
    },
  );

  it('computes nh3_mg_l, retention factors, and risk classification', () => {
    expect(calculateNh3MgL(1.472, 0.00563855384336188)).toBeCloseTo(0.008299951257428688, 10);
    expect(getFallbackTanRetention(6.0)).toBe(0.2);
    expect(getFallbackTanRetention(5.0)).toBe(0.2);
    expect(getFallbackTanRetention(4.0)).toBe(0.45);
    expect(getFallbackTanRetention(3.0)).toBe(0.45);
    expect(getFallbackTanRetention(2.9)).toBe(0.8);

    const th = { nh3_caution: 0.02, nh3_max: 0.05, nh3_lethal: 0.2 };
    expect(classifyNh3Risk(null, th)).toBe('unknown');
    expect(classifyNh3Risk(undefined, th)).toBe('unknown');
    expect(classifyNh3Risk(Number.NaN, th)).toBe('unknown');
    expect(classifyNh3Risk(0.01, th)).toBe('safe');
    expect(classifyNh3Risk(0.02, th)).toBe('caution');
    expect(classifyNh3Risk(0.05, th)).toBe('danger');
    expect(classifyNh3Risk(0.2, th)).toBe('lethal');
  });
});

describe('validity limits (CONTRACT section 2)', () => {
  it('rejects null, NaN, -127, 85 and out-of-range temperature values', () => {
    expect(isValidTempC(null)).toBe(false);
    expect(isValidTempC(Number.NaN)).toBe(false);
    expect(isValidTempC(-127)).toBe(false);
    expect(isValidTempC(85)).toBe(false);
    expect(isValidTempC(0)).toBe(false);
    expect(isValidTempC(55)).toBe(false);
    expect(isValidTempC(28.4)).toBe(true);
    expect(sanitizeSensorValue('temp_c', -127)).toBeNull();
    expect(sanitizeSensorValue('temp_c', 85)).toBeNull();
  });

  it('enforces DO, pH, and TDS valid bounds', () => {
    expect(isValidDoMgL(null)).toBe(false);
    expect(isValidDoMgL(Number.NaN)).toBe(false);
    expect(isValidDoMgL(-0.1)).toBe(false);
    expect(isValidDoMgL(18.1)).toBe(false);
    expect(isValidDoMgL(5.5)).toBe(true);

    expect(isValidPh(1.9)).toBe(false);
    expect(isValidPh(13.1)).toBe(false);
    expect(isValidPh(7.2)).toBe(true);

    expect(isValidTdsPpm(-1)).toBe(false);
    expect(isValidTdsPpm(5001)).toBe(false);
    expect(isValidTdsPpm(450)).toBe(true);
  });
});

describe('MovingAverage (CONTRACT section 2)', () => {
  it('smooths 5, 6, 5, 6, 5 to 5.4 and clears on fault', () => {
    const ma = new MovingAverage(5, isValidDoMgL);
    expect(ma.push(5)).toBeCloseTo(5.0, 10);
    expect(ma.push(6)).toBeCloseTo(5.5, 10);
    expect(ma.push(5)).toBeCloseTo(16 / 3, 10);
    expect(ma.push(6)).toBeCloseTo(5.5, 10);
    expect(ma.push(5)).toBeCloseTo(5.4, 10);
    expect(ma.length).toBe(5);

    // Fault clears buffer and returns null
    expect(ma.push(null)).toBeNull();
    expect(ma.length).toBe(0);
    expect(ma.push(Number.NaN)).toBeNull();
    expect(ma.length).toBe(0);

    // Fresh valid reading starts from empty buffer
    expect(ma.push(6)).toBeCloseTo(6.0, 10);
    expect(ma.length).toBe(1);
  });
});

describe('Zod schemas (CONTRACT section 12)', () => {
  it('accepts all four shared species profiles and confirms they are unconfirmed', () => {
    expect(speciesList).toHaveLength(4);
    for (const item of speciesList) {
      const parsed = SpeciesProfileSchema.parse(item);
      expect(parsed.confirmed).toBe(false);
    }
  });

  it('accepts valid SensorFrame and rejects invalid source/types', () => {
    const valid = SensorFrameSchema.safeParse({
      temp_c: 28.4,
      do_mg_l: 6.2,
      ph: 7.1,
      tds_ppm: 450,
      temp_smoothed: 28.4,
      do_smoothed: 6.1,
      ph_smoothed: 7.1,
      updated_at_ms: 1766752200000,
      source: 'simulated',
    });
    expect(valid.success).toBe(true);

    const invalid = SensorFrameSchema.safeParse({
      temp_c: 28.4,
      do_mg_l: 6.2,
      ph: 7.1,
      tds_ppm: 450,
      temp_smoothed: 28.4,
      do_smoothed: 6.1,
      ph_smoothed: 7.1,
      updated_at_ms: 1766752200000,
      source: 'unknown',
    });
    expect(invalid.success).toBe(false);
  });

  it('accepts/rejects RelayMap, Thresholds, DeviceStatus, Control, RelayState, MlLatest, FeedLog, AuditEntry, Alert', () => {
    const relays = { heater: 0, air_pump: 1, filter_pump: 1, grow_light: 0 };
    expect(RelayMapSchema.safeParse(relays).success).toBe(true);
    expect(RelayMapSchema.safeParse({ ...relays, heater: 2 }).success).toBe(false);

    expect(
      ThresholdsSchema.safeParse({
        temp_min: 25,
        temp_max: 30,
        temp_hyst: 1.5,
        ph_min: 6.5,
        ph_max: 8.5,
        do_min: 4.5,
        do_ideal_max: 6.0,
        do_crit: 2.0,
        do_hyst: 1.0,
        tds_max: 800,
        nh3_caution: 0.02,
        nh3_max: 0.05,
        nh3_lethal: 0.2,
      }).success,
    ).toBe(true);

    expect(
      DeviceStatusSchema.safeParse({
        last_heartbeat_ms: 1766752200000,
        firmware_mode: 'ONLINE_AUTO',
        fw_version: '0.1.0',
        config_version: 1,
      }).success,
    ).toBe(true);

    expect(
      ControlSchema.safeParse({
        mode: 'MANUAL',
        manual: {
          relays,
          command_id: 'cmd-1',
          issued_at_ms: 1000,
          expires_at_ms: 601000,
        },
      }).success,
    ).toBe(true);

    // Rejects manual duration > 600 s
    expect(
      ControlSchema.safeParse({
        mode: 'MANUAL',
        manual: {
          relays,
          command_id: 'cmd-2',
          issued_at_ms: 1000,
          expires_at_ms: 602000,
        },
      }).success,
    ).toBe(false);

    expect(
      RelayStateSchema.safeParse({
        relays,
        reason: {
          heater: { code: 'RULE_HOLD', text: 'Within deadband' },
          air_pump: { code: 'RULE_DO_LOW', text: 'DO below min' },
          filter_pump: { code: 'DEFAULT_ON', text: '24/7 biofilter' },
          grow_light: { code: 'SCHEDULE_OFF', text: 'Night' },
        },
        changed_at_ms: { heater: 1000, air_pump: 1000, filter_pump: 1000, grow_light: 1000 },
        ack_command_id: null,
      }).success,
    ).toBe(true);

    expect(
      MlLatestSchema.safeParse({
        computed_at_ms: 1000,
        valid_until_ms: 601000,
        tan_est_mg_l: 1.5,
        f_nh3: 0.01,
        nh3_mg_l: 0.015,
        risk_level: 'safe',
        do_forecast_1h: 5.0,
        do_forecast_3h: 4.6,
        temp_forecast_1h: 28.0,
        forecast_alert: false,
        forecast_message: '',
        anomaly_flag: false,
        anomaly_sensor: null,
        anomaly_reason: '',
        ml_actions: { heater: 0, air_pump: 0 },
        model_version: 'v1-phase1',
      }).success,
    ).toBe(true);

    expect(
      FeedLogSchema.safeParse({
        timestamp: 1000,
        feed_grams: 20,
        protein_pct: 40,
        tank_volume_l: 500,
        daily_tan_kg_contrib: 0.000736,
        delta_tan_mg_l: 1.472,
        notes: 'Morning feed',
        command_id: 'cmd-feed-1',
        created_by: 'uid-123',
      }).success,
    ).toBe(true);

    expect(
      AuditEntrySchema.safeParse({
        timestamp: 1000,
        relay: 'air_pump',
        prev_state: 0,
        new_state: 1,
        source: 'AUTO_RULE',
        reason_code: 'DO_LOW',
        reason: 'DO below minimum',
        cooldown_overridden: false,
        sensor_snapshot: { do_smoothed: 4.2 },
      }).success,
    ).toBe(true);

    expect(
      AlertSchema.safeParse({
        timestamp: 1000,
        severity: 'danger',
        parameter: 'do_mg_l',
        current_value: 4.1,
        ideal_range: '4.5-6.0 mg/L',
        deviation_text: '-0.4 mg/L below min DO',
        message: 'DO low',
        channels_sent: ['in_app'],
        acknowledged: false,
        acknowledged_at: null,
        dedup_key: 'tank_1:do_mg_l:danger',
      }).success,
    ).toBe(true);
  });
});
