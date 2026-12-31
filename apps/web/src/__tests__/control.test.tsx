// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import type { ActiveConfig, Control, RelayState, SensorFrame } from '@jaldrishti/core';
import { ControlPage } from '../routes/ControlPage.js';
import { deriveCommandAckStatus } from '../hooks/useRelays.js';

const baseConfig: ActiveConfig = {
  version: 1,
  species_id: 'tilapia',
  thresholds: {
    temp_min: 25,
    temp_max: 30,
    temp_hyst: 1.5,
    ph_min: 6.5,
    ph_max: 8.5,
    do_min: 4.5,
    do_ideal_max: 6.0,
    do_crit: 2.0,
    do_hyst: 1.0,
    tds_max: 800,
    nh3_caution: 0.02,
    nh3_max: 0.05,
    nh3_lethal: 0.2,
  },
  cooldowns: {
    heater_min_s: 300,
    air_pump_min_s: 300,
    ml_latch_min_s: 900,
    heater_guard_s: 1800,
  },
  schedules: {
    grow_light_on: '06:00',
    grow_light_off: '18:00',
    feed_pause_s: 900,
    post_feed_aeration_s: 2700,
  },
};

const baseRelayState: RelayState = {
  relays: { heater: 0, air_pump: 1, filter_pump: 1, grow_light: 1 },
  reason: {
    heater: { code: 'HEATER_HOLD', text: 'Within hysteresis band' },
    air_pump: { code: 'AIR_CRITICAL_ON', text: 'Critical DO (1.80 <= 2 mg/L)' },
    filter_pump: { code: 'FILTER_DEFAULT_ON', text: 'Continuous 24/7 biofilter circulation' },
    grow_light: { code: 'LIGHT_SCHEDULE_ON', text: 'Photoperiod 06:00–18:00 IST' },
  },
  changed_at_ms: { heater: 1000, air_pump: 1000, filter_pump: 1000, grow_light: 1000 },
  ack_command_id: 'cmd-1',
};

const baseSensors: SensorFrame = {
  temp_c: 27.5,
  do_mg_l: 1.8,
  ph: 7.2,
  tds_ppm: 320,
  temp_smoothed: 27.5,
  do_smoothed: 1.8,
  ph_smoothed: 7.2,
  updated_at_ms: 50_000,
  source: 'simulated',
};

describe('ControlPage (/control)', () => {
  it('prevents viewer from commanding relays or schedules', () => {
    render(
      <ControlPage
        nodeId="sim_tank"
        db={null}
        userRole="viewer"
        relayState={baseRelayState}
        control={{ mode: 'AUTO' }}
        config={baseConfig}
        sensors={baseSensors}
        ml={null}
        nowMs={50_000}
      />,
    );

    expect(screen.getByText(/Read-only access/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Feeding now' })).toBeDisabled();
    expect(screen.getByRole('switch', { name: /AUTO/ })).toBeDisabled();
  });

  it('shows safety override banner when manual request is overridden and opens Why? drawer', async () => {
    const user = userEvent.setup();
    const manualControl: Control = {
      mode: 'MANUAL',
      manual: {
        relays: { heater: 0, air_pump: 0, filter_pump: 1, grow_light: 1 },
        command_id: 'cmd-1',
        issued_at_ms: 40_000,
        expires_at_ms: 640_000,
      },
    };

    render(
      <ControlPage
        nodeId="sim_tank"
        db={null}
        userRole="operator"
        relayState={baseRelayState}
        control={manualControl}
        config={baseConfig}
        sensors={baseSensors}
        ml={null}
        nowMs={50_000}
      />,
    );

    expect(screen.getByText('Safety rule overrode manual request')).toBeInTheDocument();
    expect(screen.getAllByText(/Cooldown: 251s left/).length).toBeGreaterThanOrEqual(1);

    const whyButtons = screen.getAllByRole('button', { name: 'Why?' });
    await user.click(whyButtons[1]!); // Air pump
    expect(screen.getByRole('dialog', { name: /Why is Air Pump ON\?/ })).toBeInTheDocument();
    expect(screen.getByText('Code: AIR_CRITICAL_ON')).toBeInTheDocument();
  });

  it('derives pending, acked, and no_response after 10 s', () => {
    expect(deriveCommandAckStatus('cmd-9', 10_000, 'cmd-8', 15_000)).toBe('pending');
    expect(deriveCommandAckStatus('cmd-9', 10_000, 'cmd-9', 15_000)).toBe('acked');
    expect(deriveCommandAckStatus('cmd-9', 10_000, 'cmd-8', 20_000)).toBe('no_response');
  });
});
