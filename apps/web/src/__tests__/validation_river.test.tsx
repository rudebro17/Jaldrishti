// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import type { Firestore } from 'firebase/firestore';
import type { MlLatest, SensorFrame, SpeciesProfile } from '@jaldrishti/core';
import speciesData from '../../../../shared/species.json';
import * as firestoreMod from '../lib/firebase/firestore.js';
import {
  buildValidationCsv,
  computeValidationMetrics,
  convertTanToAsN,
  daysSinceCalibration,
  NH3_TO_N_FACTOR,
  type ValidationEntry,
} from '../lib/validation.js';
import { ValidationPage } from '../routes/ValidationPage.js';
import { RiverPage } from '../routes/RiverPage.js';
import { AppShell } from '../components/shell/AppShell.js';

const fakeFs = {} as Firestore;
const speciesList = speciesData as SpeciesProfile[];

function makeValEntry(
  source: 'real' | 'simulated',
  kitNh3: number,
  predNh3: number,
): ValidationEntry {
  return {
    id: `${source}-${kitNh3}-${predNh3}`,
    timestamp: 1766752200000,
    source,
    kit_brand: 'API',
    kit_tan_original: 0.5,
    kit_basis: 'as_N',
    kit_tan_mg_l: 0.5,
    computed_kit_nh3_mg_l: kitNh3,
    system_predicted_nh3_mg_l: predNh3,
    absolute_error_mg_l: Math.abs(predNh3 - kitNh3),
    sensor_snapshot: { temp_c: 28, do_mg_l: 6, ph: 7.4, tds_ppm: 320 },
    feed_last_24h_g: 20,
    notes: 'Test entry',
  };
}

describe('validation maths, basis conversion, and CSV export', () => {
  it('converts as_NH3 to as_N and keeps as_N unchanged', () => {
    expect(convertTanToAsN(1.0, 'as_N')).toBe(1.0);
    expect(convertTanToAsN(1.0, 'as_NH3')).toBeCloseTo(NH3_TO_N_FACTOR, 6);
  });

  it('computes MAE and bias per source without pooling real and simulated, requiring n >= 5', () => {
    const entries: ValidationEntry[] = [
      makeValEntry('real', 0.01, 0.012),
      makeValEntry('real', 0.02, 0.022),
      makeValEntry('real', 0.03, 0.032),
      makeValEntry('real', 0.04, 0.042),
      // 4 real entries -> not enough! Even with 2 simulated entries, never pooled!
      makeValEntry('simulated', 0.05, 0.06),
      makeValEntry('simulated', 0.06, 0.07),
    ];

    const real4 = computeValidationMetrics(entries, 'real');
    expect(real4.n).toBe(4);
    expect(real4.sufficient).toBe(false);
    expect(real4.mae).toBeNull();

    entries.push(makeValEntry('real', 0.05, 0.052));
    const real5 = computeValidationMetrics(entries, 'real');
    expect(real5.n).toBe(5);
    expect(real5.sufficient).toBe(true);
    expect(real5.mae!).toBeCloseTo(0.002, 6);
    expect(real5.bias!).toBeCloseTo(0.002, 6);
  });

  it('exports CSV with explicit units in headers', () => {
    const csv = buildValidationCsv([makeValEntry('real', 0.01, 0.012)]);
    expect(csv).toContain('kit_tan_mg_l_as_n,computed_kit_nh3_mg_l_as_n,system_predicted_nh3_mg_l_as_n,absolute_error_mg_l_as_n');
    expect(csv).toContain('real,"API",0.5000,as_N');
  });

  it('computes daysSinceCalibration', () => {
    expect(daysSinceCalibration(0, 31 * 86_400_000)).toBe(31);
  });
});

describe('ValidationPage roles and entry error calculation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const sensors: SensorFrame = {
    temp_c: 30,
    do_mg_l: 6.0,
    ph: 8.0,
    tds_ppm: 320,
    temp_smoothed: 30,
    do_smoothed: 6.0,
    ph_smoothed: 8.0,
    updated_at_ms: 1766752200000,
    source: 'real',
  };
  const ml: MlLatest = {
    computed_at_ms: 1766752200000,
    valid_until_ms: 1766752800000,
    tan_est_mg_l: 0.3,
    f_nh3: 0.0743,
    nh3_mg_l: 0.0223,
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
    model_version: 'rf-v1',
  };

  it('disables validation save for viewer and saves computed error for operator', async () => {
    const user = userEvent.setup();
    const saveSpy = vi.spyOn(firestoreMod, 'savePilotValidation').mockResolvedValue();

    const { rerender } = render(
      <ValidationPage
        nodeId="tank_1"
        firestore={fakeFs}
        userRole="viewer"
        userEmail="judge@example.com"
        sensors={sensors}
        ml={ml}
        feedLogs={[]}
        validations={[]}
        calibrations={[]}
      />,
    );
    expect(screen.getByRole('button', { name: 'Save Validation Entry' })).toBeDisabled();
    expect(screen.getAllByText('not enough readings').length).toBeGreaterThanOrEqual(1);

    rerender(
      <ValidationPage
        nodeId="tank_1"
        firestore={fakeFs}
        userRole="operator"
        userEmail="op@example.com"
        sensors={sensors}
        ml={ml}
        feedLogs={[]}
        validations={[]}
        calibrations={[]}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Save Validation Entry' }));
    expect(saveSpy).toHaveBeenCalledTimes(1);
    const savedArg = saveSpy.mock.calls[0]![2];
    expect(savedArg.absolute_error_mg_l).toBeCloseTo(
      Math.abs(savedArg.system_predicted_nh3_mg_l - savedArg.computed_kit_nh3_mg_l),
      6,
    );
  });
});

describe('RiverPage & mode switching', () => {
  it('renders permanent Concept preview banner, upstream/downstream delta, schematic SVG, and hides Feed/Control in river mode', () => {
    render(
      <MemoryRouter>
        <AppShell
          nodes={[{ id: 'river_demo', label: 'River Demo' }]}
          selectedNodeId="river_demo"
          onSelectNode={vi.fn()}
          speciesList={speciesList}
          selectedSpeciesId="tilapia"
          onSelectSpecies={vi.fn()}
          nodeMode="river"
          theme="light"
          onToggleTheme={vi.fn()}
          soundMuted={false}
          onToggleSound={vi.fn()}
        >
          <RiverPage />
        </AppShell>
      </MemoryRouter>,
    );

    expect(screen.getByText('Concept preview, simulated data')).toBeInTheDocument();
    expect(screen.getByText(/Station Delta/)).toBeInTheDocument();
    expect(screen.getByText(/Future Work: Solar GSM \/ LoRa River Nodes/)).toBeInTheDocument();
    // Feed and Control nav items are hidden in river mode
    expect(screen.queryByText('Relays & Control')).toBeNull();
    expect(screen.queryByText('Feed Log')).toBeNull();
  });
});
