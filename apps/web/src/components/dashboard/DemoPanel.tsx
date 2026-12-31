import React, { useState } from 'react';
import type { Database } from 'firebase/database';
import { Button } from '../kit/Button.js';
import { Card } from '../kit/Card.js';
import { ErrorState } from '../kit/ErrorState.js';
import { ProvenanceBadge } from '../kit/ProvenanceBadge.js';
import { StatusChip } from '../kit/StatusChip.js';
import { writeSimControl, type SimControl } from '../../lib/firebase/rtdb.js';
import { DemoDirector } from './DemoDirector.js';

const SCENARIO_OPTIONS: ReadonlyArray<{ value: SimControl['scenario']; label: string }> = [
  { value: 'normal', label: 'Normal (healthy tank)' },
  { value: 'do_fall', label: 'DO Fall (gradual drop)' },
  { value: 'do_crash', label: 'DO Crash (60–90s emergency)' },
  { value: 'post_feed', label: 'Post-Feed (DO sag + TDS rise)' },
  { value: 'temp_low', label: 'Temp Low (cold snap)' },
  { value: 'temp_high', label: 'Temp High (overheating)' },
  { value: 'probe_fault', label: 'Probe Fault (-127 / frozen pH / null DO)' },
  { value: 'recovery', label: 'Recovery (return to nominal)' },
  { value: 'internet_drop', label: 'Internet Drop (halt RTDB writes)' },
];

export interface DemoPanelProps {
  db: Database | null;
  operatorEmail: string;
}

export const DemoPanel: React.FC<DemoPanelProps> = ({ db, operatorEmail }) => {
  const [scenario, setScenario] = useState<SimControl['scenario']>('normal');
  const [speed, setSpeed] = useState<number>(1);
  const [saving, setSaving] = useState(false);
  const [confirmedScenario, setConfirmedScenario] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleApply = async () => {
    setError(null);
    setConfirmedScenario(null);
    if (!db) {
      setError('Firebase RTDB is not connected.');
      return;
    }

    setSaving(true);
    try {
      await writeSimControl(db, {
        scenario,
        speed,
        updated_at_ms: Date.now(),
        updated_by: operatorEmail,
      });
      setConfirmedScenario(`${scenario} (${speed}×)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update simulator scenario.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card
      title="Simulator Demo Controls"
      subtitle="Operator-only control for sim_tank via sim_control/sim_tank."
      actions={<ProvenanceBadge kind="SIMULATED" />}
    >
      <div className="flex flex-col gap-3">
        {error && <ErrorState title="Scenario update failed" message={error} />}

        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-1 min-w-[200px] flex-col gap-1 text-xs font-medium text-[var(--text-primary)]">
            Scenario
            <select
              value={scenario}
              onChange={(e) => setScenario(e.target.value as SimControl['scenario'])}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-sm text-[var(--text-primary)]"
            >
              {SCENARIO_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex w-28 flex-col gap-1 text-xs font-medium text-[var(--text-primary)]">
            Speed
            <select
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-sm text-[var(--text-primary)] tabular-nums"
            >
              <option value={1}>1×</option>
              <option value={2}>2×</option>
              <option value={5}>5×</option>
              <option value={10}>10×</option>
            </select>
          </label>

          <Button variant="primary" size="md" loading={saving} onClick={handleApply}>
            Apply Scenario
          </Button>
        </div>

        {confirmedScenario && (
          <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <StatusChip tone="optimal" label={`Applied: ${confirmedScenario}`} />
          </div>
        )}

        <DemoDirector db={db} operatorEmail={operatorEmail} />
      </div>
    </Card>
  );
};
