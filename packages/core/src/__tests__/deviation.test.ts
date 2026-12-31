import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  calculateHealthScore,
  evaluateParameter,
  validateSpeciesProfileBounds,
  type DeviationStatus,
  type EvaluatedParameter,
  type SpeciesProfile,
  type Thresholds,
} from '../index.js';

interface DeviationVectorFile {
  profile: Thresholds;
  rohu_nh3_profile: Thresholds;
  tds_baseline: number;
  cases: Array<{
    label: string;
    param: EvaluatedParameter;
    value: number | null;
    use_rohu?: boolean;
    expected_status: DeviationStatus;
    expected_delta?: number;
  }>;
}

const repoRoot = resolve(import.meta.dirname, '../../../..');
const vectors = JSON.parse(
  readFileSync(resolve(repoRoot, 'shared/test-vectors/deviation.json'), 'utf8'),
) as DeviationVectorFile;
const speciesList = JSON.parse(
  readFileSync(resolve(repoRoot, 'shared/species.json'), 'utf8'),
) as SpeciesProfile[];

describe('evaluateParameter against shared/test-vectors/deviation.json', () => {
  it.each(vectors.cases)(
    '$label',
    ({ param, value, use_rohu, expected_status, expected_delta }) => {
      const profile = use_rohu ? vectors.rohu_nh3_profile : vectors.profile;
      const result = evaluateParameter(param, value, profile, vectors.tds_baseline);
      expect(result.status).toBe(expected_status);
      if (expected_delta !== undefined) {
        expect(result.delta).toBeCloseTo(expected_delta, 4);
      }
    },
  );
});

describe('calculateHealthScore', () => {
  it('computes 100 minus 10 (caution), 25 (danger), 45 (critical)', () => {
    const res = calculateHealthScore({
      temp_c: { status: 'CAUTION', delta: 0.5, unit: '°C', text: '+0.5' },
      do_mg_l: { status: 'CRITICAL', delta: -2.5, unit: 'mg/L', text: 'Critical' },
      ph: { status: 'OPTIMAL', delta: 0, unit: 'pH', text: 'OK' },
      tds_ppm: { status: 'DANGER', delta: 100, unit: 'ppm', text: 'High' },
    });
    expect(res.incomplete).toBe(false);
    expect(res.score).toBe(100 - 10 - 45 - 25); // 20
    expect(res.cautionCount).toBe(1);
    expect(res.dangerCount).toBe(1);
    expect(res.criticalCount).toBe(1);
  });

  it('returns incomplete=true and score=null when any core sensor is UNKNOWN', () => {
    const res = calculateHealthScore({
      temp_c: { status: 'UNKNOWN', delta: null, unit: '°C', text: 'Check probe' },
      do_mg_l: { status: 'OPTIMAL', delta: 0, unit: 'mg/L', text: 'OK' },
      ph: { status: 'OPTIMAL', delta: 0, unit: 'pH', text: 'OK' },
      tds_ppm: { status: 'OPTIMAL', delta: 0, unit: 'ppm', text: 'OK' },
    });
    expect(res.incomplete).toBe(true);
    expect(res.score).toBeNull();
  });
});

describe('validateSpeciesProfileBounds', () => {
  it('accepts all four seeded species profiles', () => {
    for (const s of speciesList) {
      expect(validateSpeciesProfileBounds(s)).toEqual([]);
    }
  });

  it('rejects invalid min >= max and do_crit >= do_min', () => {
    const invalid: SpeciesProfile = {
      ...speciesList[0]!,
      temp_min: 31,
      temp_max: 29,
      do_crit: 5.0,
      do_min: 4.5,
    };
    const errors = validateSpeciesProfileBounds(invalid);
    expect(errors.length).toBeGreaterThanOrEqual(2);
  });
});
