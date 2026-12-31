// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import type { MlLatest, RelayState, SensorFrame, SpeciesProfile } from '@jaldrishti/core';
import speciesData from '../../../../shared/species.json';
import {
  Dialog,
  EmptyState,
  ErrorState,
  Gauge,
  StaleOverlay,
  StatusChip,
  Tabs,
  Toggle,
  type StatusTone,
} from '../components/kit/index.js';
import { DashboardPage } from '../routes/DashboardPage.js';
import { AppRoutes } from '../App.js';

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('StatusChip', () => {
  it.each<[StatusTone, string]>([
    ['optimal', 'Optimal'],
    ['caution', 'Caution'],
    ['danger', 'Danger'],
    ['critical', 'Critical'],
    ['offline', 'Offline'],
    ['unknown', 'Unknown'],
  ])('renders icon and accessible label for %s', (tone, expectedText) => {
    const { container } = render(<StatusChip tone={tone} />);
    expect(screen.getByRole('status')).toHaveTextContent(expectedText);
    expect(container.querySelector('svg')).not.toBeNull();
  });
});

describe('Gauge', () => {
  it('renders ideal zone, value, unit, and marker for valid reading', () => {
    render(
      <Gauge
        label="Dissolved Oxygen"
        value={5.4}
        unit="mg/L"
        min={0}
        max={12}
        idealMin={4.5}
        idealMax={6.0}
        tone="optimal"
        provenance="LIVE"
      />,
    );
    expect(screen.getByText('5.4')).toBeInTheDocument();
    expect(screen.getByTestId('gauge-ideal-zone')).toBeInTheDocument();
    expect(screen.getByTestId('gauge-marker')).toBeInTheDocument();
    expect(screen.getByText('LIVE')).toBeInTheDocument();
  });

  it('renders No data and omits marker when value is null', () => {
    render(
      <Gauge
        label="Temperature"
        value={null}
        unit="°C"
        min={15}
        max={40}
        idealMin={25}
        idealMax={30}
        tone="optimal"
      />,
    );
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByText('No data')).toBeInTheDocument();
    expect(screen.queryByTestId('gauge-marker')).toBeNull();
  });
});

describe('EmptyState, ErrorState, StaleOverlay', () => {
  it('renders EmptyState and ErrorState with retry action', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    render(
      <>
        <EmptyState title="Nothing here" description="No records found." />
        <ErrorState message="Network timeout" onRetry={onRetry} />
      </>,
    );

    expect(screen.getByText('Nothing here')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Network timeout');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('renders StaleOverlay with IST timestamp when stale', () => {
    render(
      <StaleOverlay isStale={true} lastUpdatedMs={1766752200000}>
        <div>Cached metric</div>
      </StaleOverlay>,
    );
    expect(screen.getByText('Stale data')).toBeInTheDocument();
    expect(screen.getByText(/Last updated .* IST/)).toBeInTheDocument();
  });
});

describe('Keyboard navigation & interactive controls', () => {
  it('navigates Tabs with ArrowRight and ArrowLeft', async () => {
    const user = userEvent.setup();
    const Wrapper: React.FC = () => {
      const [id, setId] = React.useState('sense');
      return (
        <Tabs
          activeId={id}
          onChange={setId}
          items={[
            { id: 'sense', label: 'Sense', content: <div>Sense panel</div> },
            { id: 'predict', label: 'Predict', content: <div>Predict panel</div> },
            { id: 'act', label: 'Act', content: <div>Act panel</div> },
          ]}
        />
      );
    };

    render(<Wrapper />);
    const senseTab = screen.getByRole('tab', { name: 'Sense' });
    senseTab.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Predict' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Predict panel')).toBeInTheDocument();

    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: 'Sense' })).toHaveAttribute('aria-selected', 'true');
  });

  it('toggles switch and closes Dialog on Escape', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const Wrapper: React.FC = () => {
      const [checked, setChecked] = React.useState(false);
      return (
        <>
          <Toggle checked={checked} onChange={setChecked} label="Air Pump" />
          <Dialog open={true} onClose={onClose} title="Confirm">
            <p>Body</p>
          </Dialog>
        </>
      );
    };

    render(<Wrapper />);
    const sw = screen.getByRole('switch', { name: 'Air Pump' });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    await user.click(sw);
    expect(sw).toHaveAttribute('aria-checked', 'true');

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('DashboardPage & AppRoutes', () => {
  it('renders Sense, Predict, and Act bands and accepts CONTRACT props', () => {
    const species = (speciesData as SpeciesProfile[])[0]!;
    const sensors: SensorFrame = {
      temp_c: 28.4,
      do_mg_l: 6.1,
      ph: 7.2,
      tds_ppm: 420,
      temp_smoothed: 28.4,
      do_smoothed: 6.0,
      ph_smoothed: 7.2,
      updated_at_ms: 1766752200000,
      source: 'simulated',
    };
    const ml: MlLatest = {
      computed_at_ms: 1766752200000,
      valid_until_ms: 1766752800000,
      tan_est_mg_l: 1.2,
      f_nh3: 0.01,
      nh3_mg_l: 0.012,
      risk_level: 'safe',
      do_forecast_1h: 5.7,
      do_forecast_3h: 5.2,
      temp_forecast_1h: 28.2,
      forecast_alert: false,
      forecast_message: '',
      anomaly_flag: false,
      anomaly_sensor: null,
      anomaly_reason: '',
      ml_actions: { heater: 0, air_pump: 0 },
      model_version: 'v1-phase1',
    };
    const relayState: RelayState = {
      relays: { heater: 0, air_pump: 1, filter_pump: 1, grow_light: 1 },
      reason: {
        heater: { code: 'HOLD', text: 'OK' },
        air_pump: { code: 'ON', text: 'Active' },
        filter_pump: { code: 'ON', text: '24/7' },
        grow_light: { code: 'ON', text: 'Schedule' },
      },
      changed_at_ms: {
        heater: 1766752200000,
        air_pump: 1766752200000,
        filter_pump: 1766752200000,
        grow_light: 1766752200000,
      },
      ack_command_id: null,
    };

    render(
      <DashboardPage
        nodeId="sim_tank"
        species={species}
        sensors={sensors}
        ml={ml}
        relayState={relayState}
      />,
    );

    expect(screen.getByRole('heading', { name: '1. Sense' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '2. Predict' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '3. Act' })).toBeInTheDocument();
    expect(screen.getAllByText('SIMULATED').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('ESTIMATED').length).toBeGreaterThanOrEqual(1);
  });

  it('shows honest Not built yet state on unbuilt routes', () => {
    render(
      <MemoryRouter initialEntries={['/history']}>
        <AppRoutes />
      </MemoryRouter>,
    );
    expect(screen.getByText('Not built yet')).toBeInTheDocument();
  });
});

describe('WCAG AA contrast verification (light & dark themes)', () => {
  const lightPairs: Array<[string, string, string]> = [
    ['light text-primary on bg-canvas', '#161b1a', '#f7f5f0'],
    ['light text-primary on bg-surface', '#161b1a', '#ffffff'],
    ['light text-secondary on bg-surface', '#4b5553', '#ffffff'],
    ['light text-secondary on bg-surface-muted', '#4b5553', '#efece5'],
    ['light brand-primary-fg on brand-primary', '#ffffff', '#0b6e6e'],
    ['light brand-subtle-fg on brand-subtle', '#085757', '#e2f1f0'],
    ['light status-optimal', '#14532d', '#e7f6ec'],
    ['light status-caution', '#78350f', '#fef3c7'],
    ['light status-danger', '#9a3412', '#ffedd5'],
    ['light status-critical', '#991b1b', '#fee2e2'],
    ['light status-offline', '#374151', '#e5e7eb'],
  ];

  const darkPairs: Array<[string, string, string]> = [
    ['dark text-primary on bg-canvas', '#f2f5f4', '#0f1413'],
    ['dark text-primary on bg-surface', '#f2f5f4', '#171e1d'],
    ['dark text-secondary on bg-surface', '#b2bfbc', '#171e1d'],
    ['dark text-secondary on bg-surface-muted', '#b2bfbc', '#202927'],
    ['dark brand-primary-fg on brand-primary', '#0a1d1b', '#2dd4bf'],
    ['dark brand-subtle-fg on brand-subtle', '#5eead4', '#132d2b'],
    ['dark status-optimal', '#86efac', '#12291b'],
    ['dark status-caution', '#fde68a', '#2e2209'],
    ['dark status-danger', '#fdba74', '#2f1b0e'],
    ['dark status-critical', '#fca5a5', '#311214'],
    ['dark status-offline', '#d1d5db', '#24292e'],
  ];

  it.each([...lightPairs, ...darkPairs])(
    'meets WCAG AA (>= 4.5:1) for %s',
    (_name, fg, bg) => {
      expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
    },
  );
});
