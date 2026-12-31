import React, { useState } from 'react';
import {
  calculateDeltaTanMgL,
  estimateAmmoniaFromFeed24h,
  type SpeciesProfile,
} from '@jaldrishti/core';
import { Card } from '../kit/Card.js';
import { ProvenanceBadge } from '../kit/ProvenanceBadge.js';
import { Stat } from '../kit/Stat.js';
import { StatusChip, toneFromRiskLevel } from '../kit/StatusChip.js';

export interface WhatIfCalculatorProps {
  initialTempC: number;
  initialPh: number;
  initialFeedG: number;
  tankVolumeL: number;
  doMgL: number | null;
  species: SpeciesProfile;
}

export const WhatIfCalculator: React.FC<WhatIfCalculatorProps> = ({
  initialTempC,
  initialPh,
  initialFeedG,
  tankVolumeL,
  doMgL,
  species,
}) => {
  const [simTemp, setSimTemp] = useState(initialTempC);
  const [simPh, setSimPh] = useState(initialPh);
  const [simFeedG, setSimFeedG] = useState(initialFeedG);

  const deltaTan = simFeedG > 0 && tankVolumeL > 0 ? calculateDeltaTanMgL(simFeedG, 40, tankVolumeL) : 0;
  const est = estimateAmmoniaFromFeed24h({
    deltaTan24hMgL: deltaTan,
    tempC: simTemp,
    ph: simPh,
    doMgL,
    thresholds: species,
  });

  return (
    <Card
      title="What-If Calculator (Writes Nothing)"
      subtitle="Explore how pH, temperature, and feed weight affect toxic NH3. Pure local calculator — no database writes."
      actions={<ProvenanceBadge kind="ESTIMATED" />}
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-3 text-xs">
          <label className="flex flex-col gap-1">
            <span className="flex justify-between">
              <span>Temperature (°C)</span>
              <strong className="tabular-nums">{simTemp.toFixed(1)} °C</strong>
            </span>
            <input
              type="range"
              min={15}
              max={38}
              step={0.5}
              value={simTemp}
              onChange={(e) => setSimTemp(Number(e.target.value))}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="flex justify-between">
              <span>pH</span>
              <strong className="tabular-nums">{simPh.toFixed(2)}</strong>
            </span>
            <input
              type="range"
              min={6.0}
              max={9.5}
              step={0.05}
              value={simPh}
              onChange={(e) => setSimPh(Number(e.target.value))}
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="flex justify-between">
              <span>Feed (g at 40% protein in {tankVolumeL} L)</span>
              <strong className="tabular-nums">{simFeedG} g</strong>
            </span>
            <input
              type="range"
              min={0}
              max={500}
              step={5}
              value={simFeedG}
              onChange={(e) => setSimFeedG(Number(e.target.value))}
            />
          </label>
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3">
          <div className="flex items-center justify-between gap-2">
            <Stat
              label="Simulated NH3 (as N)"
              value={est.nh3EstMgL !== null ? est.nh3EstMgL.toFixed(4) : 'unknown'}
              unit={est.nh3EstMgL !== null ? 'mg/L' : undefined}
              hint={
                est.fNh3 !== null
                  ? `f_NH3 = ${(est.fNh3 * 100).toFixed(2)}% · Raw ΔTAN = ${deltaTan.toFixed(3)} mg/L`
                  : 'Adjust sliders'
              }
            />
            <StatusChip tone={toneFromRiskLevel(est.riskLevel)} />
          </div>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Calculator only — never saved to Firestore or sent to the tank controller.
          </p>
        </div>
      </div>
    </Card>
  );
};
