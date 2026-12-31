import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  createInitialControllerState,
  evaluateRelays,
  sanitizeSensorValue,
  type ActiveConfig,
  type Control,
  type MlLatest,
  type SensorFrame,
} from '../index.js';

interface RelayVectorFile {
  config: ActiveConfig;
  sequences: Array<{
    name: string;
    steps: Array<{
      t_ms: number;
      temp_c: number | null;
      do_mg_l: number | null;
      expected_air_pump?: 0 | 1;
      expected_air_code?: string;
      expected_heater?: 0 | 1;
      expected_heater_code?: string;
    }>;
  }>;
}

const repoRoot = resolve(import.meta.dirname, '../../../..');
const vectors = JSON.parse(
  readFileSync(resolve(repoRoot, 'shared/test-vectors/relays.json'), 'utf8'),
) as RelayVectorFile;

function makeFrame(temp: number | null, doVal: number | null, tMs: number): SensorFrame {
  const sTemp = sanitizeSensorValue('temp_c', temp);
  const sDo = sanitizeSensorValue('do_mg_l', doVal);
  return {
    temp_c: sTemp,
    do_mg_l: sDo,
    ph: 7.2,
    tds_ppm: 320,
    temp_smoothed: sTemp,
    do_smoothed: sDo,
    ph_smoothed: 7.2,
    updated_at_ms: tMs,
    source: 'simulated',
  };
}

describe('evaluateRelays against shared/test-vectors/relays.json', () => {
  it.each(vectors.sequences)('sequence: $name', ({ steps }) => {
    let state = createInitialControllerState(steps[0]!.t_ms);
    for (const step of steps) {
      state = { ...state, last_roundtrip_ms: step.t_ms };
      const frame = makeFrame(step.temp_c, step.do_mg_l, step.t_ms);
      const res = evaluateRelays(frame, null, vectors.config, { mode: 'AUTO' }, state, step.t_ms);
      state = res.nextState;

      if (step.expected_air_pump !== undefined) {
        expect(res.relays.air_pump).toBe(step.expected_air_pump);
      }
      if (step.expected_air_code !== undefined) {
        expect(res.reasons.air_pump.code).toBe(step.expected_air_code);
      }
      if (step.expected_heater !== undefined) {
        expect(res.relays.heater).toBe(step.expected_heater);
      }
      if (step.expected_heater_code !== undefined) {
        expect(res.reasons.heater.code).toBe(step.expected_heater_code);
      }
    }
  });
});

describe('evaluateRelays safety, precedence, and edge cases (CONTRACT 8 & 9)', () => {
  const cfg = vectors.config;

  it('forces heater OFF on null, -127, and 85 temperature readings', () => {
    for (const badTemp of [null, -127, 85]) {
      const t = 2_000_000;
      const state = {
        ...createInitialControllerState(t),
        relays: { heater: 1 as const, air_pump: 1 as const, filter_pump: 1 as const, grow_light: 1 as const },
      };
      const res = evaluateRelays(makeFrame(badTemp, 6.0, t), null, cfg, { mode: 'AUTO' }, state, t);
      expect(res.relays.heater).toBe(0);
      expect(res.reasons.heater.code).toBe('HEATER_PROBE_FAULT');
    }
  });

  it('forces air pump ON immediately when DO probe is lost (null)', () => {
    const t = 2_000_000;
    const state = {
      ...createInitialControllerState(t),
      relays: { heater: 0 as const, air_pump: 0 as const, filter_pump: 1 as const, grow_light: 1 as const },
      changed_at_ms: { heater: t - 10_000, air_pump: t - 10_000, filter_pump: t, grow_light: t },
    };
    const res = evaluateRelays(makeFrame(27.5, null, t), null, cfg, { mode: 'AUTO' }, state, t);
    expect(res.relays.air_pump).toBe(1);
    expect(res.reasons.air_pump.code).toBe('AIR_PROBE_FAULT_ON');
  });

  it('manual mode cannot override critical DO, overheat, or probe fault', () => {
    const t = 2_000_000;
    const state = createInitialControllerState(t);
    const control: Control = {
      mode: 'MANUAL',
      manual: {
        relays: { heater: 1, air_pump: 0, filter_pump: 0, grow_light: 1 },
        command_id: 'cmd-man-1',
        issued_at_ms: t - 10_000,
        expires_at_ms: t + 300_000,
      },
    };

    // Critical DO (1.8) + Overheat (31.5 >= 30+1)
    const res = evaluateRelays(makeFrame(31.5, 1.8, t), null, cfg, control, state, t);
    expect(res.relays.air_pump).toBe(1);
    expect(res.manualOverriddenBySafety.air_pump).toBe(true);
    expect(res.relays.heater).toBe(0);
    expect(res.manualOverriddenBySafety.heater).toBe(true);
    // Non-critical manual relays still follow manual
    expect(res.relays.filter_pump).toBe(0);
  });

  it('ignores stale ML and latches fresh ML air_pump request for 900 s', () => {
    const t = 2_000_000;
    let state = {
      ...createInitialControllerState(t),
      relays: { heater: 0 as const, air_pump: 0 as const, filter_pump: 1 as const, grow_light: 0 as const },
    };

    const staleMl: MlLatest = {
      computed_at_ms: t - 700_000,
      valid_until_ms: t - 100_000,
      tan_est_mg_l: 1.0,
      f_nh3: 0.01,
      nh3_mg_l: 0.01,
      risk_level: 'safe',
      do_forecast_1h: 4.1,
      do_forecast_3h: 3.5,
      temp_forecast_1h: 27.5,
      forecast_alert: true,
      forecast_message: 'Low DO forecast',
      anomaly_flag: false,
      anomaly_sensor: null,
      anomaly_reason: '',
      ml_actions: { heater: 0, air_pump: 1 },
      model_version: 'v1',
    };

    // Stale ML ignored
    const resStale = evaluateRelays(makeFrame(27.5, 5.6, t), staleMl, cfg, { mode: 'AUTO' }, state, t);
    expect(resStale.relays.air_pump).toBe(0);

    // Fresh ML triggers ON and latches for 900 s
    const freshMl: MlLatest = { ...staleMl, computed_at_ms: t, valid_until_ms: t + 600_000 };
    const resFresh = evaluateRelays(makeFrame(27.5, 5.6, t), freshMl, cfg, { mode: 'AUTO' }, state, t);
    expect(resFresh.relays.air_pump).toBe(1);
    expect(resFresh.reasons.air_pump.code).toBe('AIR_ML_ON');
    state = resFresh.nextState;

    // 700 s later (ML itself expired >600s, but 900s latch still active) -> stays ON
    const t2 = t + 700_000;
    state = { ...state, last_roundtrip_ms: t2 };
    const resLatched = evaluateRelays(makeFrame(27.5, 5.6, t2), freshMl, cfg, { mode: 'AUTO' }, state, t2);
    expect(resLatched.relays.air_pump).toBe(1);
  });

  it('leaves MANUAL and enters LOCAL_FAILSAFE at 60 s without server round-trip', () => {
    const t0 = 2_000_000;
    const state = {
      ...createInitialControllerState(t0),
      last_roundtrip_ms: t0,
    };
    const control: Control = {
      mode: 'MANUAL',
      manual: {
        relays: { heater: 0, air_pump: 0, filter_pump: 0, grow_light: 1 },
        command_id: 'cmd-1',
        issued_at_ms: t0,
        expires_at_ms: t0 + 600_000,
      },
    };

    const t60 = t0 + 60_000;
    const res = evaluateRelays(makeFrame(27.5, 4.0, t60), null, cfg, control, state, t60);
    expect(res.nextState.in_failsafe).toBe(true);
    // Filter returns to AUTO 24/7 ON, Air Pump turns ON for low DO
    expect(res.relays.filter_pump).toBe(1);
    expect(res.relays.air_pump).toBe(1);
  });

  it('does not reapply expired manual command', () => {
    const t0 = 2_000_000;
    const state = { ...createInitialControllerState(t0), last_roundtrip_ms: t0 + 700_000 };
    const expiredControl: Control = {
      mode: 'MANUAL',
      manual: {
        relays: { heater: 0, air_pump: 0, filter_pump: 0, grow_light: 1 },
        command_id: 'cmd-expired',
        issued_at_ms: t0,
        expires_at_ms: t0 + 600_000,
      },
    };

    const res = evaluateRelays(
      makeFrame(27.5, 6.0, t0 + 700_000),
      null,
      cfg,
      expiredControl,
      state,
      t0 + 700_000,
    );
    expect(res.relays.filter_pump).toBe(1);
    expect(res.reasons.filter_pump.code).toBe('FILTER_DEFAULT_ON');
  });

  it('trips heater guard after 1800 s with < 0.3 C rise', () => {
    const t0 = 2_000_000;
    let state = {
      ...createInitialControllerState(t0),
      relays: { heater: 0 as const, air_pump: 1 as const, filter_pump: 1 as const, grow_light: 1 as const },
    };

    // Turn heater ON at 24.0 C
    const r1 = evaluateRelays(makeFrame(24.0, 6.0, t0), null, cfg, { mode: 'AUTO' }, state, t0);
    expect(r1.relays.heater).toBe(1);
    state = { ...r1.nextState, last_roundtrip_ms: t0 + 1800_000 };

    // 1800 s later temp only rose 0.1 C -> guard trips OFF
    const r2 = evaluateRelays(
      makeFrame(24.1, 6.0, t0 + 1800_000),
      null,
      cfg,
      { mode: 'AUTO' },
      state,
      t0 + 1800_000,
    );
    expect(r2.relays.heater).toBe(0);
    expect(r2.reasons.heater.code).toBe('HEATER_GUARD_OFF');
  });

  it('forces grow light OFF when clock is unknown or tank is overheating', () => {
    const t = 2_000_000;
    const state = createInitialControllerState(t);

    const unknownClock = evaluateRelays(
      makeFrame(27.5, 6.0, t),
      null,
      cfg,
      { mode: 'AUTO' },
      state,
      t,
      { valid: false, hour: null, minute: null },
    );
    expect(unknownClock.relays.grow_light).toBe(0);
    expect(unknownClock.reasons.grow_light.code).toBe('LIGHT_CLOCK_UNKNOWN_OFF');

    const overheat = evaluateRelays(
      makeFrame(31.2, 6.0, t),
      null,
      cfg,
      { mode: 'AUTO' },
      state,
      t,
      { valid: true, hour: 12, minute: 0 },
    );
    expect(overheat.relays.grow_light).toBe(0);
    expect(overheat.reasons.grow_light.code).toBe('LIGHT_OVERHEAT_OFF');
  });
});
