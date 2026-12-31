import React, { useState } from 'react';
import {
  calculateDailyTanKg,
  calculateDeltaTanMgL,
  estimateAmmoniaFromFeed24h,
  type SpeciesProfile,
} from '@jaldrishti/core';
import { Card } from '../kit/Card.js';
import { ProvenanceBadge } from '../kit/ProvenanceBadge.js';
import { StatusChip, toneFromRiskLevel } from '../kit/StatusChip.js';

export interface ShowTheMathsProps {
  feedGrams24h: number;
  proteinPct: number;
  tankVolumeL: number;
  deltaTan24hMgL: number;
  tempC: number | null;
  ph: number | null;
  doMgL: number | null;
  species: SpeciesProfile;
}

export const ShowTheMaths: React.FC<ShowTheMathsProps> = ({
  feedGrams24h,
  proteinPct,
  tankVolumeL,
  deltaTan24hMgL,
  tempC,
  ph,
  doMgL,
  species,
}) => {
  const [open, setOpen] = useState(false);

  const est = estimateAmmoniaFromFeed24h({
    deltaTan24hMgL,
    tempC,
    ph,
    doMgL,
    thresholds: species,
  });

  const feedKg = feedGrams24h / 1000;
  const dailyTanKg = calculateDailyTanKg(feedGrams24h, proteinPct);
  const sampleDelta = tankVolumeL > 0 ? calculateDeltaTanMgL(feedGrams24h, proteinPct, tankVolumeL) : 0;

  return (
    <Card
      title="Show the Maths (Explainable Estimate)"
      subtitle="Step-by-step substitution from feed mass balance and aqueous equilibrium."
      actions={
        <div className="flex items-center gap-2">
          <ProvenanceBadge kind="ESTIMATED" />
          <button
            type="button"
            onClick={() => setOpen((p) => !p)}
            aria-expanded={open}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] cursor-pointer"
          >
            {open ? 'Hide steps' : 'Show steps'}
          </button>
        </div>
      }
    >
      {!open ? (
        <p className="text-xs text-[var(--text-secondary)]">
          Click <strong>Show steps</strong> to inspect substituted equations, retention assumptions,
          and peer-reviewed citations (Ebeling et al. 2006; Emerson et al. 1975).
        </p>
      ) : (
        <ol className="flex flex-col gap-2.5 text-xs tabular-nums">
          <li className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-2.5">
            <p className="font-semibold text-[var(--text-primary)]">
              1. Daily TAN Production (Ebeling, Timmons &amp; Bisogni, 2006)
            </p>
            <p className="mt-1 font-mono">
              Daily_TAN_kg = ({feedKg.toFixed(3)} kg) × ({(proteinPct / 100).toFixed(2)}) × 0.092 ={' '}
              <strong>{dailyTanKg.toFixed(6)} kg</strong> ({(dailyTanKg * 1000).toFixed(2)} g TAN)
            </p>
          </li>

          <li className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-2.5">
            <p className="font-semibold text-[var(--text-primary)]">
              2. Raw Tank TAN Concentration Load
            </p>
            <p className="mt-1 font-mono">
              ΔTAN = ({dailyTanKg.toFixed(6)} × 10⁶) / {tankVolumeL} L ={' '}
              <strong>{deltaTan24hMgL > 0 ? deltaTan24hMgL.toFixed(3) : sampleDelta.toFixed(3)} mg/L</strong>
            </p>
          </li>

          <li className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-2.5">
            <p className="font-semibold text-[var(--text-primary)]">
              3. Biofilter Retention Factor{' '}
              <span className="font-normal text-[var(--status-caution-fg)]">(ASSUMPTION)</span>
            </p>
            <p className="mt-1">
              ASSUMPTION (CONTRACT §7): DO ≥ 5 → 0.20; 3 ≤ DO &lt; 5 → 0.45; DO &lt; 3 → 0.80.
            </p>
            <p className="mt-1 font-mono">
              Effective TAN estimate ={' '}
              {est.tanEstMgL !== null && est.retentionFactor !== null
                ? `${deltaTan24hMgL.toFixed(3)} × ${est.retentionFactor.toFixed(2)} = ${est.tanEstMgL.toFixed(4)} mg/L`
                : 'unknown (requires valid Temp, pH, and >0 g feed)'}
            </p>
          </li>

          <li className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-2.5">
            <p className="font-semibold text-[var(--text-primary)]">
              4. Acid Dissociation &amp; Un-ionized NH3 Fraction (Emerson et al., 1975)
            </p>
            <p className="mt-1 font-mono">
              pKa = 0.09018 + 2729.92 / ({tempC !== null ? tempC.toFixed(1) : '—'} + 273.15) ={' '}
              {est.pKa !== null ? est.pKa.toFixed(4) : '—'}
            </p>
            <p className="mt-1 font-mono">
              f_NH3 = 1 / (1 + 10^(pKa - {ph !== null ? ph.toFixed(2) : '—'})) ={' '}
              {est.fNh3 !== null ? `${(est.fNh3 * 100).toFixed(3)}%` : '—'}
            </p>
          </li>

          <li className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-2.5">
            <div>
              <p className="font-semibold text-[var(--text-primary)]">
                5. Estimated Un-ionized NH3 (as N)
              </p>
              <p className="mt-1 font-mono">
                NH3 = TAN_est × f_NH3 ={' '}
                <strong>
                  {est.nh3EstMgL !== null ? `${est.nh3EstMgL.toFixed(4)} mg/L as N` : 'unknown'}
                </strong>
              </p>
            </div>
            <StatusChip tone={toneFromRiskLevel(est.riskLevel)} />
          </li>
        </ol>
      )}
    </Card>
  );
};
