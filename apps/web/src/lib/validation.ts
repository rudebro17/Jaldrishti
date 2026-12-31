import { calculateFNh3, formatTimestampIst, type DataSource } from '@jaldrishti/core';

export type KitBasis = 'as_N' | 'as_NH3';

/** Stoichiometric conversion from NH3 mass to N mass: 14.007 / 17.031 */
export const NH3_TO_N_FACTOR = 14.007 / 17.031;

export function convertTanToAsN(reading: number, basis: KitBasis): number {
  return basis === 'as_N' ? reading : reading * NH3_TO_N_FACTOR;
}

export interface ValidationEntry {
  id?: string;
  timestamp: number;
  source: DataSource;
  kit_brand: string;
  kit_tan_original: number;
  kit_basis: KitBasis;
  kit_tan_mg_l: number; // normalized as N
  computed_kit_nh3_mg_l: number;
  system_predicted_nh3_mg_l: number;
  absolute_error_mg_l: number;
  sensor_snapshot: {
    temp_c: number | null;
    do_mg_l: number | null;
    ph: number | null;
    tds_ppm: number | null;
  };
  feed_last_24h_g: number;
  notes: string;
}

export interface CalibrationEntry {
  id?: string;
  timestamp: number;
  probe: 'pH' | 'DO' | 'TDS' | 'Temp';
  method: string;
  measured_before: number;
  measured_after: number;
  performed_by: string;
  next_due_days: number;
}

export interface ValidationMetrics {
  n: number;
  sufficient: boolean;
  mae: number | null;
  bias: number | null;
}

export function computeKitNh3FromSnapshot(
  tanAsN: number,
  tempC: number,
  ph: number,
): number {
  return tanAsN * calculateFNh3(tempC, ph);
}

/**
 * Compute MAE and Bias (predicted - kit) strictly within a single source ("real" or "simulated").
 * Real and simulated entries are NEVER pooled.
 */
export function computeValidationMetrics(
  entries: ReadonlyArray<ValidationEntry>,
  source: DataSource,
): ValidationMetrics {
  const filtered = entries.filter((e) => e.source === source);
  const n = filtered.length;
  if (n < 5) {
    return { n, sufficient: false, mae: null, bias: null };
  }

  let absSum = 0;
  let signedSum = 0;
  for (const e of filtered) {
    const diff = e.system_predicted_nh3_mg_l - e.computed_kit_nh3_mg_l;
    absSum += Math.abs(diff);
    signedSum += diff;
  }

  return {
    n,
    sufficient: true,
    mae: absSum / n,
    bias: signedSum / n,
  };
}

export function buildValidationCsv(entries: ReadonlyArray<ValidationEntry>): string {
  const header =
    'timestamp_ist,source,kit_brand,kit_tan_original,kit_basis,kit_tan_mg_l_as_n,computed_kit_nh3_mg_l_as_n,system_predicted_nh3_mg_l_as_n,absolute_error_mg_l_as_n,temp_c,do_mg_l,ph,tds_ppm,notes';
  const rows = entries.map((e) => {
    const ts = formatTimestampIst(e.timestamp).replaceAll(',', '');
    const brand = `"${e.kit_brand.replaceAll('"', '""')}"`;
    const notes = `"${(e.notes || '').replaceAll('"', '""')}"`;
    return [
      ts,
      e.source,
      brand,
      e.kit_tan_original.toFixed(4),
      e.kit_basis,
      e.kit_tan_mg_l.toFixed(4),
      e.computed_kit_nh3_mg_l.toFixed(5),
      e.system_predicted_nh3_mg_l.toFixed(5),
      e.absolute_error_mg_l.toFixed(5),
      e.sensor_snapshot.temp_c ?? '',
      e.sensor_snapshot.do_mg_l ?? '',
      e.sensor_snapshot.ph ?? '',
      e.sensor_snapshot.tds_ppm ?? '',
      notes,
    ].join(',');
  });
  return [header, ...rows].join('\n');
}

export function daysSinceCalibration(timestampMs: number, nowMs: number): number {
  return Math.max(0, Math.floor((nowMs - timestampMs) / 86_400_000));
}
