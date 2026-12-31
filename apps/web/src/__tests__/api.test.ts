import { describe, expect, it, vi, afterEach } from 'vitest';
import { requestPrediction, type PredictRequestPayload } from '../lib/api.js';

const samplePayload: PredictRequestPayload = {
  node_id: 'sim_tank',
  species: 'tilapia',
  thresholds: {
    temp_min: 25,
    do_min: 4.5,
    nh3_caution: 0.02,
    nh3_max: 0.05,
    nh3_lethal: 0.2,
  },
  sensors: { temp_c: 30, do_mg_l: 6.0, ph: 8.0, tds_ppm: 320 },
  feed_24h_g: 20,
  protein_pct: 40,
  tank_volume_L: 500,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('apps/web/src/lib/api.ts', () => {
  it('falls back to client-side physics marked "service unavailable, physics estimate" on network error', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network down'));

    const res = await requestPrediction('http://localhost:8000/api/v1', 'tok', samplePayload);
    expect(res.fromFallback).toBe(true);
    expect(res.notice).toBe('service unavailable, physics estimate');
    expect(res.data.f_nh3).toBeCloseTo(0.0743194, 5);
    expect(res.data.nh3_mg_l).toBeGreaterThan(0);
  });

  it('returns validated server response when API succeeds', async () => {
    const serverMl = {
      computed_at_ms: 1000,
      valid_until_ms: 601000,
      tan_est_mg_l: 0.2944,
      f_nh3: 0.0743194,
      nh3_mg_l: 0.02188,
      risk_level: 'caution',
      do_forecast_1h: null,
      do_forecast_3h: null,
      temp_forecast_1h: null,
      forecast_alert: false,
      forecast_message: '',
      anomaly_flag: false,
      anomaly_sensor: null,
      anomaly_reason: '',
      ml_actions: { heater: 0, air_pump: 0 },
      model_version: 'physics-v1',
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(serverMl), { status: 200 }),
    );

    const res = await requestPrediction('http://localhost:8000/api/v1', 'tok', samplePayload);
    expect(res.fromFallback).toBe(false);
    expect(res.notice).toBeNull();
    expect(res.data.model_version).toBe('physics-v1');
  });
});
