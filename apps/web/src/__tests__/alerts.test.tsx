// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import type { Firestore } from 'firebase/firestore';
import * as firestoreMod from '../lib/firebase/firestore.js';
import { AlertsPage, buildAuditCsv } from '../routes/AlertsPage.js';
import { playAlertSiren } from '../lib/sound.js';

const fakeFs = {} as Firestore;

const sampleAlerts: firestoreMod.AlertRecord[] = [
  {
    id: 'a1',
    timestamp: 1766752200000,
    severity: 'critical',
    parameter: 'nh3_mg_l',
    current_value: 0.25,
    ideal_range: '< 0.02 mg/L as N',
    deviation_text: 'NH3 0.2500 mg/L (lethal)',
    message: 'Stop feeding immediately and perform a 25–30% dechlorinated water change.',
    channels_sent: ['telegram'],
    acknowledged: false,
    acknowledged_at: null,
    dedup_key: 'sim_tank:nh3_mg_l:critical',
  },
];

const sampleAudit: firestoreMod.AuditRecord[] = [
  {
    id: 'ev-1',
    timestamp: 1766752200000,
    relay: 'air_pump',
    prev_state: 0,
    new_state: 1,
    source: 'AUTO_RULE',
    reason_code: 'AIR_CRITICAL_ON',
    reason: 'Critical DO <= 2.0 mg/L',
    cooldown_overridden: true,
    sensor_snapshot: { do_smoothed: 1.8 },
  },
];

describe('AlertsPage (/alerts), sound mute, roles, and audit trail', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('disables Acknowledge for viewer (permission denial) and allows operator', async () => {
    const user = userEvent.setup();
    const ackSpy = vi.spyOn(firestoreMod, 'acknowledgeAlert').mockResolvedValue();

    const { rerender } = render(
      <AlertsPage
        nodeId="sim_tank"
        firestore={fakeFs}
        userRole="viewer"
        alerts={sampleAlerts}
        audit={sampleAudit}
        soundEnabled={false}
        soundMuted={false}
        onEnableSound={vi.fn()}
        onToggleMute={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'Acknowledge' })).toBeDisabled();
    expect(screen.getByText(/Browser notifications require this app tab to remain open/)).toBeInTheDocument();

    rerender(
      <AlertsPage
        nodeId="sim_tank"
        firestore={fakeFs}
        userRole="operator"
        alerts={sampleAlerts}
        audit={sampleAudit}
        soundEnabled={false}
        soundMuted={false}
        onEnableSound={vi.fn()}
        onToggleMute={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Acknowledge' }));
    expect(ackSpy).toHaveBeenCalledWith(fakeFs, 'sim_tank', 'a1');
  });

  it('filters audit trail, expands sensor snapshot, and exports CSV', async () => {
    const user = userEvent.setup();
    render(
      <AlertsPage
        nodeId="sim_tank"
        firestore={fakeFs}
        userRole="operator"
        alerts={sampleAlerts}
        audit={sampleAudit}
        soundEnabled={true}
        soundMuted={true}
        onEnableSound={vi.fn()}
        onToggleMute={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'View' }));
    expect(screen.getByText(/"do_smoothed":1\.8/)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Filter by relay'), 'heater');
    expect(screen.getByText('No matching audit entries')).toBeInTheDocument();

    const csv = buildAuditCsv(sampleAudit);
    expect(csv).toContain('air_pump,0,1,AUTO_RULE,AIR_CRITICAL_ON');
  });

  it('does not play sound siren when muted', () => {
    expect(playAlertSiren(true)).toBe(false);
  });
});
