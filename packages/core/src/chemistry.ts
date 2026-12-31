import type { RiskLevel, Thresholds } from './schemas.js';

/**
 * Exact aquaculture chemistry formulas per CONTRACT Section 7:
 * - Ebeling, Timmons & Bisogni (2006) TAN mass balance
 * - Emerson et al. (1975) pKa and un-ionized NH3 fraction (f_NH3)
 */

export const TAN_STOICHIOMETRIC_CONSTANT = 0.092;

export function calculateDailyTanKg(feedGrams: number, proteinPct: number): number {
  return (feedGrams / 1000) * (proteinPct / 100) * TAN_STOICHIOMETRIC_CONSTANT;
}

export function calculateDeltaTanMgL(
  feedGrams: number,
  proteinPct: number,
  tankVolumeL: number,
): number {
  if (tankVolumeL <= 0) {
    throw new RangeError('tankVolumeL must be positive');
  }
  const dailyTanKg = calculateDailyTanKg(feedGrams, proteinPct);
  return (dailyTanKg * 1e6) / tankVolumeL;
}

/** Emerson et al. (1975) acid dissociation constant pKa (valid 0..50 C). */
export function calculatePKa(tempC: number): number {
  return 0.09018 + 2729.92 / (tempC + 273.15);
}

/** Emerson et al. (1975) toxic un-ionized NH3 fraction f_NH3 in (0, 1). */
export function calculateFNh3(tempC: number, ph: number): number {
  const pKa = calculatePKa(tempC);
  return 1 / (1 + Math.pow(10, pKa - ph));
}

export function calculateNh3MgL(tanMgL: number, fNh3: number): number {
  return tanMgL * fNh3;
}

/**
 * Fallback retention factor of feed TAN (ASSUMPTION per CONTRACT Section 7):
 * - DO >= 5: 0.20
 * - 3 <= DO < 5: 0.45
 * - DO < 3: 0.80
 */
export function getFallbackTanRetention(doMgL: number): number {
  if (doMgL >= 5) return 0.2;
  if (doMgL >= 3) return 0.45;
  return 0.8;
}

/**
 * Classify ammonia risk per CONTRACT Section 7.
 * Missing temp, pH, feed/TAN data yields "unknown", never "safe".
 */
export function classifyNh3Risk(
  nh3MgL: number | null | undefined,
  thresholds: Pick<Thresholds, 'nh3_caution' | 'nh3_max' | 'nh3_lethal'>,
): RiskLevel {
  if (nh3MgL === null || nh3MgL === undefined || !Number.isFinite(nh3MgL)) {
    return 'unknown';
  }
  if (nh3MgL >= thresholds.nh3_lethal) return 'lethal';
  if (nh3MgL >= thresholds.nh3_max) return 'danger';
  if (nh3MgL >= thresholds.nh3_caution) return 'caution';
  return 'safe';
}
