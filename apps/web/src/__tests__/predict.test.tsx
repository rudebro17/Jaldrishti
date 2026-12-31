// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import {
  createInitialControllerState,
  evaluateRelays,
  type ActiveConfig,
  type MlLatest,
  type SensorFrame,
  type SpeciesProfile,
} from '@jaldrishti/core';
import speciesData from '../../../../shared/species.json';
import { PredictSection } from '../components/dashboard/PredictSection.js';

const tilapia = (speciesData as SpeciesProfile[])[0]!;

describe('PredictSection & Warning-then-Pump integration', () => {
  it('renders early-warning banner, dashed forecast chart, model version, and expired state', () => {
    const ml: MlLatest = {
      computed_at_ms: 1_000_000,
      valid_until_ms: 1_600_000,
      tan_est_mg_l: 0.3,
      f_nh3: 0.017,
      nh3_mg_l: 0.0051,
      risk_level: 'safe',
      do_forecast_1h: 4.2,
      do_forecast_3h: 3.5,
      temp_forecast_1h: 27.4,
      forecast_alert: true,
      forecast_message: 'DO dropping; projected 4.20 mg/L in 1h.',
      anomaly_flag: false,
      anomaly_sensor: null,
      anomaly_reason: '',
      ml_actions: { heater: 0, air_pump: 1 },
      model_version: 'rf-v1',
    };

    const { container, rerender } = render(
      <PredictSection
        ml={ml}
        doHistory={[5.4, 5.2, 5.0, 4.8]}
        species={tilapia}
        nowMs={1_100_000}
      />,
    );

    expect(screen.getByText('Early Warning')).toBeInTheDocument();
    expect(screen.getByText('DO dropping; projected 4.20 mg/L in 1h.')).toBeInTheDocument();
    expect(screen.getByText('rf-v1')).toBeInTheDocument();
    expect(screen.getByText('Fresh')).toBeInTheDocument();
    expect(container.querySelector('[data-testid="do-forecast-dashed"]')).not.toBeNull();

    // Expired ML
    rerender(
      <PredictSection
        ml={ml}
        doHistory={[5.4, 5.2, 5.0, 4.8]}
        species={tilapia}
        nowMs={1_700_000}
      />,
    );
    expect(screen.getByText('Expired ML')).toBeInTheDocument();
  });

  it('renders probe fault badge when anomaly_flag is true', () => {
    const mlFault: MlLatest = {
      computed_at_ms: 1_000_000,
      valid_until_ms: 1_600_000,
      tan_est_mg_l: null,
      f_nh3: null,
      nh3_mg_l: null,
      risk_level: 'unknown',
      do_forecast_1h: null,
      do_forecast_3h: null,
      temp_forecast_1h: null,
      forecast_alert: false,
      forecast_message: '',
      anomaly_flag: true,
      anomaly_sensor: 'do_mg_l',
      anomaly_reason: 'Frozen DO probe over 30+ min',
      ml_actions: { heater: 0, air_pump: 1 },
      model_version: 'rf-v1',
    };

    render(<PredictSection ml={mlFault} doHistory={[6.0, 6.0]} species={tilapia} nowMs={1_100_000} />);
    expect(screen.getByText('Check Probe')).toBeInTheDocument();
    expect(screen.getByText(/Frozen DO probe over 30\+ min/)).toBeInTheDocument();
  });

  it('warning-then-pump chain: ML forecast alert turns air_pump ON before DO crosses do_min', () => {
    const t = 2_000_000;
    const state = {
      ...createInitialControllerState(t),
      relays: { heater: 0 as const, air_pump: 0 as const, filter_pump: 1 as const, grow_light: 1 as const },
    };
    const cfg: ActiveConfig = {
      version: 1,
      species_id: 'tilapia',
      thresholds: tilapia,
      cooldowns: { heater_min_s: 300, air_pump_min_s: 300, ml_latch_min_s: 900, heater_guard_s: 1800 },
      schedules: { grow_light_on: '06:00', grow_light_off: '18:00', feed_pause_s: 900, post_feed_aeration_s: 2700 },
    };
    const sensors: SensorFrame = {
      temp_c: 27.5,
      do_mg_l: 4.8, // Still above do_min (4.5)
      ph: 7.2,
      tds_ppm: 320,
      temp_smoothed: 27.5,
      do_smoothed: 4.8,
      ph_smoothed: 7.2,
      updated_at_ms: t,
      source: 'simulated',
    };
    const ml: MlLatest = {
      computed_at_ms: t,
      valid_until_ms: t + 600_000,
      tan_est_mg_l: 0.3,
      f_nh3: 0.01,
      nh3_mg_l: 0.003,
      risk_level: 'safe',
      do_forecast_1h: 4.1,
      do_forecast_3h: 3.4,
      temp_forecast_1h: 27.5,
      forecast_alert: true,
      forecast_message: 'DO dropping',
      anomaly_flag: false,
      anomaly_sensor: null,
      anomaly_reason: '',
      ml_actions: { heater: 0, air_pump: 1 },
      model_version: 'rf-v1',
    };

    const res = evaluateRelays(sensors, ml, cfg, { mode: 'AUTO' }, state, t);
    expect(res.relays.air_pump).toBe(1);
    expect(res.reasons.air_pump.code).toBe('AIR_ML_ON');
  });
});
