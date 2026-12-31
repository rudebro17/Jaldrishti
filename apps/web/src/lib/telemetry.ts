import {
  calculateFNh3,
  evaluateParameter,
  isValidPh,
  isValidTempC,
  type DeviationStatus,
  type ParameterDeviation,
  type SpeciesProfile,
} from '@jaldrishti/core';
import type { StatusTone } from '../components/kit/StatusChip.js';

export function statusToTone(status: DeviationStatus): StatusTone {
  switch (status) {
    case 'OPTIMAL':
      return 'optimal';
    case 'CAUTION':
      return 'caution';
    case 'DANGER':
      return 'danger';
    case 'CRITICAL':
      return 'critical';
    case 'UNKNOWN':
      return 'unknown';
  }
}

export function evaluateSensorCard(
  param: 'temp_c' | 'do_mg_l' | 'ph' | 'tds_ppm',
  value: number | null,
  profile: SpeciesProfile,
  tdsBaseline = 320,
): { evalResult: ParameterDeviation; tone: StatusTone; valid: boolean } {
  const evalResult = evaluateParameter(param, value, profile, tdsBaseline);
  return {
    evalResult,
    tone: statusToTone(evalResult.status),
    valid: evalResult.status !== 'UNKNOWN',
  };
}

export const BASELINE_TEMP_C = 25;
export const BASELINE_PH = 7.0;
export const BASELINE_F_NH3 = calculateFNh3(BASELINE_TEMP_C, BASELINE_PH);

export interface ToxicityMultiplierResult {
  valid: boolean;
  fNh3: number | null;
  fNh3Pct: number | null;
  multiplierVsBaseline: number | null;
}

export function computeToxicityMultiplier(
  tempC: number | null,
  ph: number | null,
): ToxicityMultiplierResult {
  if (!isValidTempC(tempC) || !isValidPh(ph)) {
    return {
      valid: false,
      fNh3: null,
      fNh3Pct: null,
      multiplierVsBaseline: null,
    };
  }
  const fNh3 = calculateFNh3(tempC, ph);
  return {
    valid: true,
    fNh3,
    fNh3Pct: fNh3 * 100,
    multiplierVsBaseline: fNh3 / BASELINE_F_NH3,
  };
}

export function formatUpdatedAgo(updatedAtMs: number | null, nowMs: number): string {
  if (updatedAtMs === null) return 'Never';
  const sec = Math.max(0, Math.floor((nowMs - updatedAtMs) / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  return `${hr}h ago`;
}
