import {
  calculateDeltaTanMgL,
  calculateFNh3,
  calculateNh3MgL,
  classifyNh3Risk,
  getFallbackTanRetention,
  isValidDoMgL,
  isValidPh,
  isValidTempC,
  MlLatestSchema,
  type MlLatest,
  type Thresholds,
} from '@jaldrishti/core';

export const API_TIMEOUT_MS = 5000;

export interface PredictRequestPayload {
  node_id: string;
  species: string;
  thresholds: Pick<Thresholds, 'temp_min' | 'do_min' | 'nh3_caution' | 'nh3_max' | 'nh3_lethal'>;
  sensors: {
    temp_c: number | null;
    do_mg_l: number | null;
    ph: number | null;
    tds_ppm: number | null;
  };
  feed_24h_g: number;
  protein_pct: number;
  tank_volume_L: number;
}

export interface PredictResult {
  data: MlLatest;
  fromFallback: boolean;
  notice: string | null;
}

export function computeClientPhysicsFallback(
  req: PredictRequestPayload,
  nowMs = Date.now(),
): MlLatest {
  const { temp_c, do_mg_l, ph } = req.sensors;
  let fNh3: number | null = null;
  let tanEst: number | null = null;
  let nh3Est: number | null = null;

  if (isValidTempC(temp_c) && isValidPh(ph)) {
    fNh3 = calculateFNh3(temp_c, ph);
    if (req.feed_24h_g > 0 && req.tank_volume_L > 0) {
      const deltaTan = calculateDeltaTanMgL(req.feed_24h_g, req.protein_pct, req.tank_volume_L);
      const retention = isValidDoMgL(do_mg_l) ? getFallbackTanRetention(do_mg_l) : 0.45;
      tanEst = deltaTan * retention;
      nh3Est = calculateNh3MgL(tanEst, fNh3);
    }
  }

  return {
    computed_at_ms: nowMs,
    valid_until_ms: nowMs + 600_000,
    tan_est_mg_l: tanEst,
    f_nh3: fNh3,
    nh3_mg_l: nh3Est,
    risk_level: classifyNh3Risk(nh3Est, req.thresholds),
    do_forecast_1h: null,
    do_forecast_3h: null,
    temp_forecast_1h: null,
    forecast_alert: false,
    forecast_message: '',
    anomaly_flag: false,
    anomaly_sensor: null,
    anomaly_reason: '',
    ml_actions: { heater: 0, air_pump: 0 },
    model_version: 'client-physics-fallback',
  };
}

export async function requestPrediction(
  baseUrl: string,
  idToken: string,
  payload: PredictRequestPayload,
): Promise<PredictResult> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, '')}/predict`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const json = (await res.json()) as unknown;
    const parsed = MlLatestSchema.parse(json);
    return { data: parsed, fromFallback: false, notice: null };
  } catch {
    return {
      data: computeClientPhysicsFallback(payload),
      fromFallback: true,
      notice: 'service unavailable, physics estimate',
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}
