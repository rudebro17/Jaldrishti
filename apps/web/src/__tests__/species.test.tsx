// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import type { SensorFrame, SpeciesProfile } from '@jaldrishti/core';
import speciesData from '../../../../shared/species.json';
import { DashboardPage } from '../routes/DashboardPage.js';
import { deriveSpeciesSyncState } from '../hooks/useNode.js';
import { SpeciesAdminDrawer, SpeciesConfirmDialog } from '../components/dashboard/index.js';

const speciesList = speciesData as SpeciesProfile[];
const tilapia = speciesList.find((s) => s.id === 'tilapia')!;
const rohu = speciesList.find((s) => s.id === 'rohu_catla')!;

describe('Species switching, sync state, and deviation chips', () => {
  it('changes deviation chips and health score for the same frame when switching Tilapia -> Rohu', () => {
    // Frame: pH 7.0, DO 4.7 mg/L -> Optimal for Tilapia (ph 6.5..8.5, do_min 4.5),
    // but Caution for Rohu (ph 7.5..8.5 -> -0.50 Danger; do_min 5.0 -> -0.3 Caution)
    const frame: SensorFrame = {
      temp_c: 27.0,
      do_mg_l: 4.7,
      ph: 7.0,
      tds_ppm: 320,
      temp_smoothed: 27.0,
      do_smoothed: 4.7,
      ph_smoothed: 7.0,
      updated_at_ms: 1766752200000,
      source: 'simulated',
    };

    const { rerender } = render(
      <DashboardPage nodeId="sim_tank" species={tilapia} sensors={frame} nowMs={1766752201000} />,
    );
    expect(screen.getByText('100 / 100')).toBeInTheDocument();
    expect(screen.getByText(/Optimal \(6\.5–8\.5\)/)).toBeInTheDocument();

    rerender(
      <DashboardPage nodeId="sim_tank" species={rohu} sensors={frame} nowMs={1766752201000} />,
    );
    // -0.3 mg/L below min DO (Caution -10) and -0.50 pH below ideal (Danger -25) => 65 / 100
    expect(screen.getByText('65 / 100')).toBeInTheDocument();
    expect(screen.getByText('-0.3 mg/L below min DO')).toBeInTheDocument();
    expect(screen.getByText('-0.50 pH below ideal')).toBeInTheDocument();
  });

  it('keeps sync state "Saved, waiting for tank" while offline/unmatched and flips to "Synced" when config_version matches', () => {
    expect(deriveSpeciesSyncState(2, 1)).toBe('waiting');
    expect(deriveSpeciesSyncState(2, undefined)).toBe('waiting');
    expect(deriveSpeciesSyncState(2, 2)).toBe('synced');

    const { rerender } = render(
      <DashboardPage nodeId="sim_tank" species={tilapia} syncState="waiting" />,
    );
    expect(screen.getByText('Saved, waiting for tank')).toBeInTheDocument();

    rerender(<DashboardPage nodeId="sim_tank" species={tilapia} syncState="synced" />);
    expect(screen.getByText('Synced to tank controller')).toBeInTheDocument();
  });

  it('shows Incomplete health score when any core sensor is UNKNOWN', () => {
    const faultFrame: SensorFrame = {
      temp_c: null,
      do_mg_l: 6.0,
      ph: 7.2,
      tds_ppm: 320,
      temp_smoothed: null,
      do_smoothed: 6.0,
      ph_smoothed: 7.2,
      updated_at_ms: 1766752200000,
      source: 'real',
    };

    render(<DashboardPage nodeId="tank_1" species={tilapia} sensors={faultFrame} />);
    expect(screen.getAllByText('Incomplete').length).toBeGreaterThanOrEqual(1);
  });

  it('shows unconfirmed expert notice in SpeciesConfirmDialog and confirms action', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();

    render(
      <SpeciesConfirmDialog
        open={true}
        targetSpecies={rohu}
        saving={false}
        error={null}
        onCancel={vi.fn()}
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByText('Reference values: confirm with an expert')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirm & Sync' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('validates custom species bounds in SpeciesAdminDrawer (min < max, do_crit < do_min)', async () => {
    const user = userEvent.setup();
    render(<SpeciesAdminDrawer open={true} onClose={vi.fn()} firestore={null} />);

    expect(screen.getByText('Reference values: confirm with an expert')).toBeInTheDocument();

    const tempMinInput = screen.getByLabelText('Temp Min (°C)');
    await user.clear(tempMinInput);
    await user.type(tempMinInput, '35');
    await user.click(screen.getByRole('button', { name: 'Save Profile' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'temp_min must be strictly less than temp_max',
    );
  });
});
