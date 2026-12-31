import {
  isValidDoMgL,
  isValidPh,
  isValidTdsPpm,
  isValidTempC,
  MovingAverage,
  sanitizeSensorValue,
  SensorFrameSchema,
  type RelayMap,
  type SensorFrame,
} from '@jaldrishti/core';

export const SCENARIOS = [
  'normal',
  'do_fall',
  'do_crash',
  'post_feed',
  'temp_low',
  'temp_high',
  'probe_fault',
  'recovery',
  'internet_drop',
] as const;

export type ScenarioName = (typeof SCENARIOS)[number];

export const ALLOWED_SIM_NODE_ID = 'sim_tank' as const;

export function assertSimNodeAllowed(nodeId: string): void {
  if (nodeId !== ALLOWED_SIM_NODE_ID) {
    throw new Error(
      `Simulator refuses node "${nodeId}". Only "${ALLOWED_SIM_NODE_ID}" is permitted.`,
    );
  }
}

/** Deterministic seeded PRNG (Mulberry32). */
function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface TankModelState {
  temp_c: number;
  do_mg_l: number;
  ph: number;
  tds_ppm: number;
  elapsed_s: number;
  scenario: ScenarioName;
}

export interface TankSimulationOptions {
  seed?: number;
  scenario?: ScenarioName;
  initial?: Partial<Pick<TankModelState, 'temp_c' | 'do_mg_l' | 'ph' | 'tds_ppm'>>;
}

const DEFAULT_RELAYS: RelayMap = {
  heater: 0,
  air_pump: 1,
  filter_pump: 1,
  grow_light: 1,
};

export class TankSimulation {
  private readonly rng: () => number;
  private readonly tempMa = new MovingAverage(5, isValidTempC);
  private readonly doMa = new MovingAverage(5, isValidDoMgL);
  private readonly phMa = new MovingAverage(5, isValidPh);

  private tempC: number;
  private doMgL: number;
  private ph: number;
  private tdsPpm: number;
  private elapsedS = 0;
  private scenario: ScenarioName;
  private frozenPhValue: number;

  constructor(options: TankSimulationOptions = {}) {
    this.rng = createRng(options.seed ?? 42);
    this.scenario = options.scenario ?? 'normal';
    this.tempC = options.initial?.temp_c ?? 27.5;
    this.doMgL = options.initial?.do_mg_l ?? 6.2;
    this.ph = options.initial?.ph ?? 7.2;
    this.tdsPpm = options.initial?.tds_ppm ?? 320;
    this.frozenPhValue = this.ph;
  }

  getScenario(): ScenarioName {
    return this.scenario;
  }

  setScenario(scenario: ScenarioName): void {
    this.scenario = scenario;
    this.elapsedS = 0;
    if (scenario === 'probe_fault') {
      this.frozenPhValue = this.ph;
    }
  }

  getState(): TankModelState {
    return {
      temp_c: this.tempC,
      do_mg_l: this.doMgL,
      ph: this.ph,
      tds_ppm: this.tdsPpm,
      elapsed_s: this.elapsedS,
      scenario: this.scenario,
    };
  }

  /** Returns false during internet_drop so the simulator halts RTDB writes to test offline failover. */
  shouldPublish(): boolean {
    return this.scenario !== 'internet_drop';
  }

  private jitter(amplitude: number): number {
    return (this.rng() * 2 - 1) * amplitude;
  }

  /**
   * Advance the tank model by `dtS` seconds with the given relay states (logical 1=ON, 0=OFF).
   * Returns a Zod-validated SensorFrame with source strictly set to "simulated".
   */
  step(dtS: number, nowMs: number, relays: RelayMap = DEFAULT_RELAYS): SensorFrame {
    this.elapsedS += dtS;

    // Relay physics effects (ready for Stage 6 rule engine feedback loop)
    const heaterEffect = relays.heater === 1 ? 0.04 * dtS : -0.004 * dtS;
    const airEffect = relays.air_pump === 1 ? 0.03 * dtS : -0.015 * dtS;
    const filterEffect = relays.filter_pump === 1 ? -0.02 * dtS : 0.05 * dtS;
    const lightHeat = relays.grow_light === 1 ? 0.005 * dtS : 0;

    let rawTemp: number | null = this.tempC;
    let rawDo: number | null = this.doMgL;
    let rawPh: number | null = this.ph;
    let rawTds: number | null = this.tdsPpm;

    switch (this.scenario) {
      case 'normal': {
        this.tempC += (27.5 - this.tempC) * 0.02 * dtS + this.jitter(0.05);
        this.doMgL += (6.2 - this.doMgL) * 0.04 * dtS + airEffect * 0.1 + this.jitter(0.08);
        this.ph += (7.2 - this.ph) * 0.02 * dtS + this.jitter(0.01);
        this.tdsPpm += (320 - this.tdsPpm) * 0.01 * dtS + filterEffect * 0.1 + this.jitter(1.5);
        break;
      }
      case 'do_fall': {
        this.tempC += (28.0 - this.tempC) * 0.01 * dtS + this.jitter(0.03);
        this.doMgL -= 0.018 * dtS + this.jitter(0.02);
        this.doMgL += relays.air_pump === 1 ? 0.005 * dtS : 0;
        this.ph += this.jitter(0.01);
        this.tdsPpm += this.jitter(1.0);
        break;
      }
      case 'do_crash': {
        // Ramps DO down rapidly to critical (<= 2.0 mg/L) within 60-90 seconds
        const rampRate = 0.068; // ~4.1 mg/L drop in 60 s, ~6.1 mg/L drop in 90 s
        this.doMgL -= rampRate * dtS;
        this.doMgL = Math.max(0.5, this.doMgL);
        this.tempC += this.jitter(0.03);
        this.ph -= 0.002 * dtS;
        this.tdsPpm += 0.2 * dtS;
        break;
      }
      case 'post_feed': {
        this.doMgL -= 0.025 * dtS;
        this.doMgL += relays.air_pump === 1 ? 0.008 * dtS : 0;
        this.ph -= 0.003 * dtS;
        this.tdsPpm += 0.8 * dtS + filterEffect;
        this.tempC += this.jitter(0.03);
        break;
      }
      case 'temp_low': {
        this.tempC -= 0.05 * dtS;
        this.tempC += heaterEffect * 0.3;
        this.tempC = Math.max(15, this.tempC);
        this.doMgL += this.jitter(0.04);
        this.ph += this.jitter(0.01);
        this.tdsPpm += this.jitter(1.0);
        break;
      }
      case 'temp_high': {
        this.tempC += 0.06 * dtS + lightHeat;
        this.tempC = Math.min(38, this.tempC);
        this.doMgL -= 0.008 * dtS; // Warm water holds less DO
        this.ph += 0.003 * dtS;
        this.tdsPpm += this.jitter(1.0);
        break;
      }
      case 'probe_fault': {
        // DS18B20 disconnect sentinel (-127), frozen pH, disconnected DO (null)
        rawTemp = -127;
        rawDo = null;
        rawPh = this.frozenPhValue;
        rawTds = this.tdsPpm;
        break;
      }
      case 'recovery': {
        this.tempC += (27.5 - this.tempC) * 0.08 * dtS + heaterEffect * 0.1;
        this.doMgL += (6.5 - this.doMgL) * 0.1 * dtS + Math.max(0, airEffect);
        this.ph += (7.2 - this.ph) * 0.06 * dtS;
        this.tdsPpm += (320 - this.tdsPpm) * 0.05 * dtS;
        break;
      }
      case 'internet_drop': {
        // Internal tank keeps evolving while publish is suppressed
        this.tempC += this.jitter(0.03);
        this.doMgL += this.jitter(0.04);
        this.ph += this.jitter(0.01);
        this.tdsPpm += this.jitter(1.0);
        break;
      }
    }

    if (this.scenario !== 'probe_fault') {
      this.tempC = Math.max(10, Math.min(45, this.tempC));
      this.doMgL = Math.max(0, Math.min(18, this.doMgL));
      this.ph = Math.max(2, Math.min(13, this.ph));
      this.tdsPpm = Math.max(0, Math.min(5000, this.tdsPpm));

      // DO quantization jitter (~0.5 mg/L steps matching bench logs)
      const quantizedDo = Math.round((this.doMgL + this.jitter(0.25)) * 2) / 2;

      rawTemp = Number(this.tempC.toFixed(2));
      rawDo = Number(Math.max(0, Math.min(18, quantizedDo)).toFixed(2));
      rawPh = Number(this.ph.toFixed(2));
      rawTds = Math.round(this.tdsPpm);
    }

    const sanitizedTemp = sanitizeSensorValue('temp_c', rawTemp);
    const sanitizedDo = sanitizeSensorValue('do_mg_l', rawDo);
    const sanitizedPh = sanitizeSensorValue('ph', rawPh);
    const sanitizedTds = isValidTdsPpm(rawTds) ? rawTds : null;

    const frame: SensorFrame = {
      temp_c: sanitizedTemp,
      do_mg_l: sanitizedDo,
      ph: sanitizedPh,
      tds_ppm: sanitizedTds,
      temp_smoothed: this.tempMa.push(sanitizedTemp),
      do_smoothed: this.doMa.push(sanitizedDo),
      ph_smoothed: this.phMa.push(sanitizedPh),
      updated_at_ms: Math.floor(nowMs),
      source: 'simulated',
    };

    return SensorFrameSchema.parse(frame);
  }
}
