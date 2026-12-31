/**
 * Physical probe validity limits per CONTRACT Section 2:
 * - temp_c: > 0 and < 55 and !== 85 (DS18B20 error codes -127 and 85 are rejected)
 * - do_mg_l: 0..18 inclusive
 * - ph: 2..13 inclusive
 * - tds_ppm: 0..5000 inclusive
 * - turbidity_pct: 0..100 inclusive
 *
 * Invalid probe readings are represented as null, never 0.
 */

export const VALID_LIMITS = {
  temp_c: { minExclusive: 0, maxExclusive: 55, rejectedValues: [-127, 85] as const },
  do_mg_l: { min: 0, max: 18 },
  ph: { min: 2, max: 13 },
  tds_ppm: { min: 0, max: 5000 },
  turbidity_pct: { min: 0, max: 100 },
} as const;

export type SensorKey = keyof typeof VALID_LIMITS;

export function isValidTempC(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value > VALID_LIMITS.temp_c.minExclusive &&
    value < VALID_LIMITS.temp_c.maxExclusive &&
    value !== 85
  );
}

export function isValidDoMgL(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= VALID_LIMITS.do_mg_l.min &&
    value <= VALID_LIMITS.do_mg_l.max
  );
}

export function isValidPh(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= VALID_LIMITS.ph.min &&
    value <= VALID_LIMITS.ph.max
  );
}

export function isValidTdsPpm(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= VALID_LIMITS.tds_ppm.min &&
    value <= VALID_LIMITS.tds_ppm.max
  );
}

export function isValidTurbidityPct(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= VALID_LIMITS.turbidity_pct.min &&
    value <= VALID_LIMITS.turbidity_pct.max
  );
}

export function isValidSensorValue(sensor: SensorKey, value: unknown): value is number {
  switch (sensor) {
    case 'temp_c':
      return isValidTempC(value);
    case 'do_mg_l':
      return isValidDoMgL(value);
    case 'ph':
      return isValidPh(value);
    case 'tds_ppm':
      return isValidTdsPpm(value);
    case 'turbidity_pct':
      return isValidTurbidityPct(value);
  }
}

export function sanitizeSensorValue(sensor: SensorKey, value: unknown): number | null {
  return isValidSensorValue(sensor, value) ? value : null;
}
