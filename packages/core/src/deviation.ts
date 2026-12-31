import type { SpeciesProfile, Thresholds } from './schemas.js';
import { isValidDoMgL, isValidPh, isValidTdsPpm, isValidTempC } from './validity.js';

export type DeviationStatus = 'OPTIMAL' | 'CAUTION' | 'DANGER' | 'CRITICAL' | 'UNKNOWN';
export type EvaluatedParameter = 'temp_c' | 'do_mg_l' | 'ph' | 'tds_ppm' | 'nh3_mg_l';

export interface ParameterDeviation {
  status: DeviationStatus;
  delta: number | null;
  unit: string;
  text: string;
}

const STATUS_SEVERITY: Record<DeviationStatus, number> = {
  UNKNOWN: -1,
  OPTIMAL: 0,
  CAUTION: 1,
  DANGER: 2,
  CRITICAL: 3,
};

function worstStatus(a: DeviationStatus, b: DeviationStatus): DeviationStatus {
  return STATUS_SEVERITY[a] >= STATUS_SEVERITY[b] ? a : b;
}

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

/**
 * Pure species-aware deviation engine per SPEC 6.2 with boundary fixes:
 * - No gaps at boundaries (inclusive <= / >= comparisons)
 * - nh3 uses species nh3_max first
 * - TDS takes the worst of drift% and tds_max rules
 * - Missing or invalid input returns UNKNOWN
 */
export function evaluateParameter(
  param: EvaluatedParameter,
  value: number | null | undefined,
  profile: Thresholds,
  tdsBaseline = 320,
): ParameterDeviation {
  switch (param) {
    case 'temp_c': {
      const unit = '°C';
      if (!isValidTempC(value)) {
        return { status: 'UNKNOWN', delta: null, unit, text: 'Check probe' };
      }
      if (value >= profile.temp_min && value <= profile.temp_max) {
        return {
          status: 'OPTIMAL',
          delta: 0,
          unit,
          text: `Optimal (${profile.temp_min}–${profile.temp_max} ${unit})`,
        };
      }
      const delta = roundTo(
        value < profile.temp_min ? value - profile.temp_min : value - profile.temp_max,
        2,
      );
      const status: DeviationStatus = Math.abs(delta) <= 1.0 ? 'CAUTION' : 'DANGER';
      const sign = delta > 0 ? '+' : '';
      const dir = delta > 0 ? 'above' : 'below';
      return {
        status,
        delta,
        unit,
        text: `${sign}${delta.toFixed(1)} ${unit} ${dir} ideal`,
      };
    }

    case 'do_mg_l': {
      const unit = 'mg/L';
      if (!isValidDoMgL(value)) {
        return { status: 'UNKNOWN', delta: null, unit, text: 'Check probe' };
      }
      if (value >= profile.do_min) {
        return {
          status: 'OPTIMAL',
          delta: 0,
          unit,
          text: `Optimal (≥ ${profile.do_min} ${unit})`,
        };
      }
      const delta = roundTo(value - profile.do_min, 2);
      if (value <= profile.do_crit) {
        return {
          status: 'CRITICAL',
          delta,
          unit,
          text: `Critical (≤ ${profile.do_crit} ${unit})`,
        };
      }
      const status: DeviationStatus = value >= profile.do_min - 0.5 ? 'CAUTION' : 'DANGER';
      return {
        status,
        delta,
        unit,
        text: `${delta.toFixed(1)} ${unit} below min DO`,
      };
    }

    case 'ph': {
      const unit = 'pH';
      if (!isValidPh(value)) {
        return { status: 'UNKNOWN', delta: null, unit, text: 'Check probe' };
      }
      if (value >= profile.ph_min && value <= profile.ph_max) {
        return {
          status: 'OPTIMAL',
          delta: 0,
          unit,
          text: `Optimal (${profile.ph_min}–${profile.ph_max})`,
        };
      }
      const delta = roundTo(
        value < profile.ph_min ? value - profile.ph_min : value - profile.ph_max,
        2,
      );
      const status: DeviationStatus = Math.abs(delta) <= 0.4 ? 'CAUTION' : 'DANGER';
      const sign = delta > 0 ? '+' : '';
      const dir = delta > 0 ? 'above' : 'below';
      return {
        status,
        delta,
        unit,
        text: `${sign}${delta.toFixed(2)} pH ${dir} ideal`,
      };
    }

    case 'tds_ppm': {
      const unit = 'ppm';
      if (!isValidTdsPpm(value)) {
        return { status: 'UNKNOWN', delta: null, unit, text: 'Check probe' };
      }
      const driftPct = tdsBaseline > 0 ? ((value - tdsBaseline) / tdsBaseline) * 100 : 0;

      let maxRuleStatus: DeviationStatus = 'OPTIMAL';
      if (value > profile.tds_max * 1.2) {
        maxRuleStatus = 'DANGER';
      } else if (value > profile.tds_max) {
        maxRuleStatus = 'CAUTION';
      }

      let driftRuleStatus: DeviationStatus = 'OPTIMAL';
      if (driftPct > 25) {
        driftRuleStatus = 'DANGER';
      } else if (driftPct >= 15) {
        driftRuleStatus = 'CAUTION';
      }

      const status = worstStatus(maxRuleStatus, driftRuleStatus);
      const delta = value > profile.tds_max ? roundTo(value - profile.tds_max, 1) : 0;

      if (status === 'OPTIMAL') {
        return {
          status,
          delta: 0,
          unit,
          text: `Optimal (≤ ${profile.tds_max} ${unit})`,
        };
      }

      const text =
        value > profile.tds_max
          ? `+${Math.round(value - profile.tds_max)} ${unit} above max`
          : `+${Math.round(driftPct)}% above baseline`;
      return { status, delta, unit, text };
    }

    case 'nh3_mg_l': {
      const unit = 'mg/L';
      if (value === null || value === undefined || !Number.isFinite(value) || value < 0) {
        return { status: 'UNKNOWN', delta: null, unit, text: 'Needs feed data' };
      }
      if (value >= profile.nh3_lethal) {
        return {
          status: 'CRITICAL',
          delta: roundTo(value - profile.nh3_lethal, 4),
          unit,
          text: `Lethal NH3 (≥ ${profile.nh3_lethal} ${unit})`,
        };
      }
      if (value >= profile.nh3_max) {
        return {
          status: 'DANGER',
          delta: roundTo(value - profile.nh3_max, 4),
          unit,
          text: `Above species max (${profile.nh3_max} ${unit})`,
        };
      }
      if (value >= profile.nh3_caution) {
        return {
          status: 'CAUTION',
          delta: roundTo(value - profile.nh3_caution, 4),
          unit,
          text: `Caution NH3 (≥ ${profile.nh3_caution} ${unit})`,
        };
      }
      return {
        status: 'OPTIMAL',
        delta: 0,
        unit,
        text: `Optimal (< ${Math.min(profile.nh3_caution, profile.nh3_max)} ${unit})`,
      };
    }
  }
}

export interface HealthScoreBreakdownItem {
  param: EvaluatedParameter;
  status: DeviationStatus;
  penalty: number;
}

export interface HealthScoreResult {
  score: number | null;
  incomplete: boolean;
  cautionCount: number;
  dangerCount: number;
  criticalCount: number;
  breakdown: HealthScoreBreakdownItem[];
}

const CORE_PARAMS: ReadonlyArray<EvaluatedParameter> = [
  'temp_c',
  'do_mg_l',
  'ph',
  'tds_ppm',
];

/**
 * Tank health score: 100 minus 10 (CAUTION), 25 (DANGER), 45 (CRITICAL).
 * If any core sensor (temp, DO, pH, TDS) is UNKNOWN, returns score: null (Incomplete).
 */
export function calculateHealthScore(
  evaluations: Partial<Record<EvaluatedParameter, ParameterDeviation>>,
): HealthScoreResult {
  const breakdown: HealthScoreBreakdownItem[] = [];
  let incomplete = false;
  let cautionCount = 0;
  let dangerCount = 0;
  let criticalCount = 0;
  let totalPenalty = 0;

  for (const param of CORE_PARAMS) {
    const ev = evaluations[param];
    if (!ev || ev.status === 'UNKNOWN') {
      incomplete = true;
      breakdown.push({ param, status: 'UNKNOWN', penalty: 0 });
    }
  }

  const allParams: ReadonlyArray<EvaluatedParameter> = [...CORE_PARAMS, 'nh3_mg_l'];
  for (const param of allParams) {
    const ev = evaluations[param];
    if (!ev || ev.status === 'UNKNOWN') continue;

    let penalty = 0;
    if (ev.status === 'CAUTION') {
      penalty = 10;
      cautionCount += 1;
    } else if (ev.status === 'DANGER') {
      penalty = 25;
      dangerCount += 1;
    } else if (ev.status === 'CRITICAL') {
      penalty = 45;
      criticalCount += 1;
    }

    totalPenalty += penalty;
    breakdown.push({ param, status: ev.status, penalty });
  }

  return {
    score: incomplete ? null : Math.max(0, Math.min(100, 100 - totalPenalty)),
    incomplete,
    cautionCount,
    dangerCount,
    criticalCount,
    breakdown,
  };
}

export function validateSpeciesProfileBounds(profile: SpeciesProfile): string[] {
  const errors: string[] = [];
  if (!(profile.temp_min < profile.temp_max)) {
    errors.push('temp_min must be strictly less than temp_max');
  }
  if (!(profile.ph_min < profile.ph_max)) {
    errors.push('ph_min must be strictly less than ph_max');
  }
  if (!(profile.do_crit < profile.do_min)) {
    errors.push('do_crit must be strictly less than do_min');
  }
  if (!(profile.do_min <= profile.do_ideal_max)) {
    errors.push('do_min must be <= do_ideal_max');
  }
  if (!(profile.nh3_caution <= profile.nh3_max && profile.nh3_max < profile.nh3_lethal)) {
    errors.push('nh3_caution <= nh3_max < nh3_lethal is required');
  }
  return errors;
}
