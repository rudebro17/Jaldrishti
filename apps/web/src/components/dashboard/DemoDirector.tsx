import React, { useEffect, useRef, useState } from 'react';
import type { Database } from 'firebase/database';
import { Button } from '../kit/Button.js';
import { ProvenanceBadge } from '../kit/ProvenanceBadge.js';
import { StatusChip } from '../kit/StatusChip.js';
import { writeSimControl, type SimControl } from '../../lib/firebase/rtdb.js';

export interface DemoStep {
  id: string;
  label: string;
  scenario: SimControl['scenario'];
  speed: number;
  durationMs: number;
}

export const DEMO_SCRIPT_STEPS: ReadonlyArray<DemoStep> = [
  { id: 'healthy', label: '1. Healthy tank', scenario: 'normal', speed: 1, durationMs: 20_000 },
  { id: 'feed', label: '2. Post-feed load', scenario: 'post_feed', speed: 2, durationMs: 25_000 },
  { id: 'do_fall', label: '3. DO falls', scenario: 'do_fall', speed: 4, durationMs: 25_000 },
  { id: 'forecast_warn', label: '4. Forecast warns & pump starts', scenario: 'do_crash', speed: 2, durationMs: 30_000 },
  { id: 'recovery', label: '5. Recovery', scenario: 'recovery', speed: 3, durationMs: 25_000 },
  { id: 'probe_fault', label: '6. Probe fault (-127 / null DO)', scenario: 'probe_fault', speed: 1, durationMs: 25_000 },
  { id: 'offline', label: '7. Device offline (internet_drop)', scenario: 'internet_drop', speed: 1, durationMs: 30_000 },
];

export interface DemoDirectorProps {
  db: Database | null;
  operatorEmail: string;
  onStepApplied?: (step: DemoStep | null) => void;
}

export const DemoDirector: React.FC<DemoDirectorProps> = ({
  db,
  operatorEmail,
  onStepApplied,
}) => {
  const [running, setRunning] = useState(false);
  const [stepIndex, setStepIndex] = useState<number>(-1);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => () => clearTimer(), []);

  const applyScenario = async (scenario: SimControl['scenario'], speed: number) => {
    if (!db) return;
    await writeSimControl(db, {
      scenario,
      speed,
      updated_at_ms: Date.now(),
      updated_by: operatorEmail,
    });
  };

  const runStep = async (idx: number) => {
    if (idx >= DEMO_SCRIPT_STEPS.length) {
      setRunning(false);
      setStepIndex(-1);
      onStepApplied?.(null);
      return;
    }
    const step = DEMO_SCRIPT_STEPS[idx]!;
    setStepIndex(idx);
    onStepApplied?.(step);
    try {
      await applyScenario(step.scenario, step.speed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo Director failed.');
      setRunning(false);
      return;
    }
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      void runStep(idx + 1);
    }, step.durationMs);
  };

  const handleStart = () => {
    setError(null);
    setRunning(true);
    void runStep(0);
  };

  const handleReset = async () => {
    clearTimer();
    setRunning(false);
    setStepIndex(-1);
    setError(null);
    onStepApplied?.(null);
    try {
      await applyScenario('normal', 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed.');
    }
  };

  const currentStep = stepIndex >= 0 ? DEMO_SCRIPT_STEPS[stepIndex] : null;

  return (
    <div className="mt-3 flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            3-Minute Demo Director (sim_tank only)
          </span>
          <ProvenanceBadge kind="SIMULATED" />
        </div>
        <div className="flex items-center gap-2">
          <Button variant="primary" size="sm" disabled={running} onClick={handleStart}>
            {running ? 'Running 3-min Demo...' : 'Run 3-min Demo'}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void handleReset()}>
            Reset Demo
          </Button>
        </div>
      </div>

      {currentStep && (
        <div className="flex items-center gap-2 text-xs">
          <StatusChip tone="caution" label={`Step ${stepIndex + 1}/${DEMO_SCRIPT_STEPS.length}`} />
          <span className="font-medium text-[var(--text-primary)]">{currentStep.label}</span>
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs text-[var(--status-critical-fg)]">
          {error}
        </p>
      )}
    </div>
  );
};
