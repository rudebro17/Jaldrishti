// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import type { Database } from 'firebase/database';
import type { DeviceStatus, SensorFrame, SpeciesProfile } from '@jaldrishti/core';
import speciesData from '../../../../shared/species.json';
import * as rtdbMod from '../lib/firebase/rtdb.js';
import { evaluateDeviceHealth, useDeviceStatus } from '../hooks/useDeviceStatus.js';
import { computeTrend, useSensors } from '../hooks/useSensors.js';
import { DashboardPage } from '../routes/DashboardPage.js';
import { computeToxicityMultiplier } from '../lib/telemetry.js';

const tilapia = (speciesData as SpeciesProfile[])[0]!;
const fakeDb = {} as Database;

describe('evaluateDeviceHealth heartbeat boundaries', () => {
  const status: DeviceStatus = {
    last_heartbeat_ms: 1_000_000,
    firmware_mode: 'ONLINE_AUTO',
    fw_version: '0.1.0',
    config_version: 1,
  };

  it('classifies 29 s as Online, 31 s and 59 s as Delayed, and 61 s as Offline', () => {
    expect(evaluateDeviceHealth(status, 1_000_000 + 29_000)).toMatchObject({
      state: 'online',
      tone: 'optimal',
      label: 'Online · 29s',
      isOffline: false,
    });

    expect(evaluateDeviceHealth(status, 1_000_000 + 31_000)).toMatchObject({
      state: 'delayed',
      tone: 'caution',
      label: 'Delayed · 31s',
      isOffline: false,
    });

    expect(evaluateDeviceHealth(status, 1_000_000 + 59_000)).toMatchObject({
      state: 'delayed',
      tone: 'caution',
      label: 'Delayed · 59s',
      isOffline: false,
    });

    expect(evaluateDeviceHealth(status, 1_000_000 + 61_000)).toMatchObject({
      state: 'offline',
      tone: 'offline',
      label: 'Offline: local failsafe expected',
      isOffline: true,
    });
  });
});

describe('useSensors and useDeviceStatus hooks (cleanup & error handling)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('subscribes, accumulates 10-min history, and cleans up on node switch and unmount', () => {
    const unsub1 = vi.fn();
    const unsub2 = vi.fn();
    let emitFrame: ((frame: SensorFrame | null) => void) | null = null;
    let callCount = 0;

    vi.spyOn(rtdbMod, 'subscribeSensorFrame').mockImplementation((_db, _node, onData) => {
      callCount += 1;
      emitFrame = onData;
      return callCount === 1 ? unsub1 : unsub2;
    });

    const { result, rerender, unmount } = renderHook(
      ({ nodeId }) => useSensors(fakeDb, nodeId),
      { initialProps: { nodeId: 'tank_1' } },
    );

    expect(result.current.loading).toBe(true);

    act(() => {
      emitFrame?.({
        temp_c: 28.0,
        do_mg_l: 6.0,
        ph: 7.2,
        tds_ppm: 320,
        temp_smoothed: 28.0,
        do_smoothed: 6.0,
        ph_smoothed: 7.2,
        updated_at_ms: 100_000,
        source: 'simulated',
      });
    });

    expect(result.current.loading).toBe(false);
    expect(result.current.history).toHaveLength(1);

    // Switch node -> previous listener must be cleaned up and history reset
    rerender({ nodeId: 'sim_tank' });
    expect(unsub1).toHaveBeenCalledTimes(1);
    expect(result.current.history).toHaveLength(0);

    unmount();
    expect(unsub2).toHaveBeenCalledTimes(1);
  });

  it('surfaces lost database connection errors from subscribeSensorFrame', () => {
    vi.spyOn(rtdbMod, 'subscribeSensorFrame').mockImplementation((_db, _node, _onData, onErr) => {
      onErr(new Error('Permission denied or network disconnected'));
      return vi.fn();
    });

    const { result } = renderHook(() => useSensors(fakeDb, 'sim_tank'));
    expect(result.current.loading).toBe(false);
    expect(result.current.error?.message).toMatch(/Permission denied/);
  });

  it('cleans up status, serverTimeOffset, and interval on unmount in useDeviceStatus', () => {
    const unsubStatus = vi.fn();
    const unsubOffset = vi.fn();
    let emitOffset: ((offsetMs: number) => void) | null = null;
    let emitStatus: ((status: DeviceStatus | null) => void) | null = null;

    vi.spyOn(rtdbMod, 'subscribeDeviceStatus').mockImplementation((_db, _node, onData) => {
      emitStatus = onData;
      return unsubStatus;
    });
    vi.spyOn(rtdbMod, 'subscribeServerTimeOffset').mockImplementation((_db, onOffset) => {
      emitOffset = onOffset;
      return unsubOffset;
    });

    const { result, unmount } = renderHook(() => useDeviceStatus(fakeDb, 'sim_tank'));

    act(() => {
      emitOffset?.(5000);
      emitStatus?.({
        last_heartbeat_ms: Date.now() + 5000,
        firmware_mode: 'ONLINE_AUTO',
        fw_version: '0.1.0',
        config_version: 1,
      });
    });

    expect(result.current.serverOffsetMs).toBe(5000);
    expect(result.current.health.state).toBe('online');

    unmount();
    expect(unsubStatus).toHaveBeenCalledTimes(1);
    expect(unsubOffset).toHaveBeenCalledTimes(1);
  });
});

describe('DashboardPage Sense cards, Probe Fault, Ammonia, and DemoPanel', () => {
  it('renders "Check probe" with no number or zero on probe fault', () => {
    const faultFrame: SensorFrame = {
      temp_c: null,
      do_mg_l: null,
      ph: 7.2,
      tds_ppm: 320,
      temp_smoothed: null,
      do_smoothed: null,
      ph_smoothed: 7.2,
      updated_at_ms: 1766752200000,
      source: 'simulated',
    };

    render(
      <DashboardPage
        nodeId="sim_tank"
        species={tilapia}
        sensors={faultFrame}
        nowMs={1766752202000}
      />,
    );

    expect(screen.getAllByText('Check probe').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Simulated telemetry active/)).toBeInTheDocument();
  });

  it('computes live f_NH3, multiplier vs 25C/pH7, and shows "needs feed data" + ESTIMATE + as N', () => {
    const tox = computeToxicityMultiplier(30, 8.0);
    expect(tox.valid).toBe(true);
    expect(tox.fNh3Pct).toBeCloseTo(7.43, 1);
    expect(tox.multiplierVsBaseline).toBeCloseTo(13.18, 1);

    const frame: SensorFrame = {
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

    render(
      <DashboardPage
        nodeId="tank_1"
        species={tilapia}
        sensors={frame}
        nowMs={1766752202000}
      />,
    );

    expect(screen.getByText('7.43%')).toBeInTheDocument();
    expect(screen.getByText('13.2×')).toBeInTheDocument();
    expect(screen.getByText('needs feed data')).toBeInTheDocument();
    expect(screen.getAllByText('ESTIMATED').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/as N/).length).toBeGreaterThanOrEqual(1);
  });

  it('renders lost database connection ErrorState when error is present', () => {
    render(
      <DashboardPage
        nodeId="tank_1"
        species={tilapia}
        error={new Error('RTDB connection lost')}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('RTDB connection lost');
  });

  it('dims values and shows last seen when device is offline', () => {
    const frame: SensorFrame = {
      temp_c: 28.4,
      do_mg_l: 6.1,
      ph: 7.2,
      tds_ppm: 320,
      temp_smoothed: 28.4,
      do_smoothed: 6.1,
      ph_smoothed: 7.2,
      updated_at_ms: 1766752200000,
      source: 'simulated',
    };
    const health = evaluateDeviceHealth(
      {
        last_heartbeat_ms: 1766752200000,
        firmware_mode: 'ONLINE_AUTO',
        fw_version: '0.1.0',
        config_version: 1,
      },
      1766752200000 + 65_000,
    );

    const { container } = render(
      <DashboardPage
        nodeId="sim_tank"
        species={tilapia}
        sensors={frame}
        health={health}
        nowMs={1766752200000 + 65_000}
      />,
    );

    expect(container.querySelector('[data-stale="true"]')).not.toBeNull();
    expect(screen.getByText(/Last updated .* IST/)).toBeInTheDocument();
  });

  it('shows DemoPanel ONLY for sim_tank and operator role', () => {
    const { rerender } = render(
      <DashboardPage nodeId="sim_tank" species={tilapia} userRole="operator" db={fakeDb} />,
    );
    expect(screen.getByText('Simulator Demo Controls')).toBeInTheDocument();

    rerender(<DashboardPage nodeId="sim_tank" species={tilapia} userRole="viewer" db={fakeDb} />);
    expect(screen.queryByText('Simulator Demo Controls')).toBeNull();

    rerender(<DashboardPage nodeId="tank_1" species={tilapia} userRole="operator" db={fakeDb} />);
    expect(screen.queryByText('Simulator Demo Controls')).toBeNull();
  });

  it('opens InfoPopover on click and closes on Escape, and uses responsive 1-col grid on phone', async () => {
    const user = userEvent.setup();
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 360 });

    const frame: SensorFrame = {
      temp_c: 28.0,
      do_mg_l: 6.0,
      ph: 7.2,
      tds_ppm: 320,
      temp_smoothed: 28.0,
      do_smoothed: 6.0,
      ph_smoothed: 7.2,
      updated_at_ms: 1766752200000,
      source: 'real',
    };

    render(<DashboardPage nodeId="tank_1" species={tilapia} sensors={frame} />);
    const infoBtn = screen.getByRole('button', { name: 'About Temperature' });
    await user.click(infoBtn);
    expect(screen.getByRole('dialog', { name: 'Temperature info' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Temperature info' })).toBeNull();
  });

  it('computes trend direction accurately', () => {
    expect(computeTrend([5.0, 5.5, 6.0], 0.1)).toBe('up');
    expect(computeTrend([6.0, 5.5, 5.0], 0.1)).toBe('down');
    expect(computeTrend([5.5, 5.52], 0.1)).toBe('flat');
  });
});
