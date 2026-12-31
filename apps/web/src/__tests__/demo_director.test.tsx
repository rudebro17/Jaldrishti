// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import type { Database } from 'firebase/database';
import * as rtdbMod from '../lib/firebase/rtdb.js';
import { DEMO_SCRIPT_STEPS, DemoDirector } from '../components/dashboard/DemoDirector.js';

const fakeDb = {} as Database;

describe('DemoDirector (3x clean reset rehearsal)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs the full 7-step demo script three times from a clean reset', async () => {
    const writeSpy = vi.spyOn(rtdbMod, 'writeSimControl').mockResolvedValue();

    render(<DemoDirector db={fakeDb} operatorEmail="op@example.com" />);

    for (let run = 1; run <= 3; run++) {
      writeSpy.mockClear();

      // Clean reset before each run
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Reset Demo' }));
      });
      expect(writeSpy).toHaveBeenLastCalledWith(
        fakeDb,
        expect.objectContaining({ scenario: 'normal', speed: 1 }),
      );
      writeSpy.mockClear();

      // Start 3-min demo script
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Run 3-min Demo' }));
      });

      for (let i = 0; i < DEMO_SCRIPT_STEPS.length; i++) {
        const step = DEMO_SCRIPT_STEPS[i]!;
        expect(writeSpy).toHaveBeenCalledWith(
          fakeDb,
          expect.objectContaining({ scenario: step.scenario, speed: step.speed }),
        );
        await act(async () => {
          await vi.advanceTimersByTimeAsync(step.durationMs);
        });
      }

      expect(writeSpy).toHaveBeenCalledTimes(DEMO_SCRIPT_STEPS.length);
    }
  });
});
