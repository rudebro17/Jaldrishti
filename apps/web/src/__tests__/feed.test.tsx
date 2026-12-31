// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import type { Firestore } from 'firebase/firestore';
import type { Database } from 'firebase/database';
import type { SensorFrame, SpeciesProfile } from '@jaldrishti/core';
import speciesData from '../../../../shared/species.json';
import * as firestoreMod from '../lib/firebase/firestore.js';
import { FeedPage } from '../routes/FeedPage.js';

const tilapia = (speciesData as SpeciesProfile[])[0]!;
const fakeFs = {} as Firestore;
const fakeRtdb = {} as Database;

const sampleSensors: SensorFrame = {
  temp_c: 30,
  do_mg_l: 6.0,
  ph: 8.0,
  tds_ppm: 320,
  temp_smoothed: 30,
  do_smoothed: 6.0,
  ph_smoothed: 8.0,
  updated_at_ms: 1766752200000,
  source: 'simulated',
};

describe('FeedPage (/feed)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('shows worked example live preview (20 g at 40% in 500 L -> 0.736 g TAN, 1.472 mg/L)', async () => {
    render(
      <FeedPage
        nodeId="sim_tank"
        firestore={fakeFs}
        rtdb={fakeRtdb}
        userRole="operator"
        userEmail="op@example.com"
        defaultVolumeL={500}
        species={tilapia}
        sensors={sampleSensors}
        logs={[]}
        control={{ mode: 'AUTO' }}
        relayState={null}
      />,
    );

    expect(screen.getByText(/0\.736 g TAN/)).toBeInTheDocument();
    expect(screen.getByText(/1\.472 mg\/L raw ΔTAN/)).toBeInTheDocument();
    expect(screen.getAllByText(/7\.43%/).length).toBeGreaterThanOrEqual(1);
    // Missing logs -> unknown, never zero
    expect(screen.getAllByText(/unknown/i).length).toBeGreaterThanOrEqual(1);
  });

  it('prevents viewer from logging feed (permission denial)', () => {
    render(
      <FeedPage
        nodeId="sim_tank"
        firestore={fakeFs}
        rtdb={fakeRtdb}
        userRole="viewer"
        userEmail="judge@example.com"
        defaultVolumeL={500}
        species={tilapia}
        sensors={sampleSensors}
        logs={[]}
        control={{ mode: 'AUTO' }}
        relayState={null}
      />,
    );

    expect(screen.getByText(/Read-only access/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Log and protect' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Log past feed' })).toBeDisabled();
  });

  it('prevents double-click duplicate submissions on Log and protect', async () => {
    const user = userEvent.setup();
    let resolveFn!: () => void;
    const spy = vi.spyOn(firestoreMod, 'logFeedEvent').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFn = () =>
            resolve({
              timestamp: 1000,
              feed_grams: 20,
              protein_pct: 40,
              tank_volume_l: 500,
              daily_tan_kg_contrib: 0.000736,
              delta_tan_mg_l: 1.472,
              notes: '',
              command_id: 'feed-1',
              created_by: 'op@example.com',
            });
        }),
    );

    render(
      <FeedPage
        nodeId="sim_tank"
        firestore={fakeFs}
        rtdb={fakeRtdb}
        userRole="operator"
        userEmail="op@example.com"
        defaultVolumeL={500}
        species={tilapia}
        sensors={sampleSensors}
        logs={[]}
        control={{ mode: 'AUTO' }}
        relayState={null}
      />,
    );

    const btn = screen.getByRole('button', { name: 'Log and protect' });
    await user.dblClick(btn);
    expect(spy).toHaveBeenCalledTimes(1);

    resolveFn();
  });

  it('shows offline device status after Log and protect when device is offline', async () => {
    const user = userEvent.setup();
    vi.spyOn(firestoreMod, 'logFeedEvent').mockResolvedValue({
      timestamp: 1000,
      feed_grams: 20,
      protein_pct: 40,
      tank_volume_l: 500,
      daily_tan_kg_contrib: 0.000736,
      delta_tan_mg_l: 1.472,
      notes: '',
      command_id: 'feed-offline',
      created_by: 'op@example.com',
    });

    render(
      <FeedPage
        nodeId="sim_tank"
        firestore={fakeFs}
        rtdb={fakeRtdb}
        userRole="operator"
        userEmail="op@example.com"
        defaultVolumeL={500}
        species={tilapia}
        sensors={sampleSensors}
        logs={[]}
        control={{ mode: 'AUTO' }}
        relayState={null}
        isDeviceOffline={true}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Log and protect' }));
    expect(await screen.findByText('Saved; device offline')).toBeInTheDocument();
  });

  it('expands Show the maths with citations and renders What-If Calculator (writes nothing)', async () => {
    const user = userEvent.setup();
    render(
      <FeedPage
        nodeId="sim_tank"
        firestore={fakeFs}
        rtdb={fakeRtdb}
        userRole="operator"
        userEmail="op@example.com"
        defaultVolumeL={500}
        species={tilapia}
        sensors={sampleSensors}
        logs={[]}
        control={{ mode: 'AUTO' }}
        relayState={null}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Show steps' }));
    expect(screen.getByText(/Ebeling, Timmons & Bisogni, 2006/)).toBeInTheDocument();
    expect(screen.getByText(/Emerson et al., 1975/)).toBeInTheDocument();
    expect(screen.getByText(/What-If Calculator \(Writes Nothing\)/)).toBeInTheDocument();
  });
});
