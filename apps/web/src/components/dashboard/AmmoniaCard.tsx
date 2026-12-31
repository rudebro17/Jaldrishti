import React from 'react';
import { classifyNh3Risk, type MlLatest, type SpeciesProfile } from '@jaldrishti/core';
import { Card } from '../kit/Card.js';
import { ProvenanceBadge } from '../kit/ProvenanceBadge.js';
import { Stat } from '../kit/Stat.js';
import { StatusChip, toneFromRiskLevel } from '../kit/StatusChip.js';
import { computeToxicityMultiplier } from '../../lib/telemetry.js';
import { InfoPopover } from './InfoPopover.js';

export interface AmmoniaCardProps {
  tempC: number | null;
  ph: number | null;
  ml: MlLatest | null;
  species: SpeciesProfile;
}

export const AmmoniaCard: React.FC<AmmoniaCardProps> = ({ tempC, ph, ml, species }) => {
  const tox = computeToxicityMultiplier(tempC, ph);
  const nh3Value = ml?.nh3_mg_l ?? null;
  const risk = nh3Value !== null ? classifyNh3Risk(nh3Value, species) : 'unknown';

  return (
    <Card
      title="Virtual Ammonia (NH3 Estimate)"
      subtitle="Un-ionized ammonia fraction computed live from temperature and pH (as N)."
      actions={
        <div className="flex items-center gap-1.5">
          <ProvenanceBadge kind="ESTIMATED" />
          <InfoPopover
            title="Virtual Ammonia (NH3)"
            body="Warm water and high pH convert harmless ammonium into toxic un-ionized NH3 (measured as N). Tracking this multiplier warns you before fish experience gill damage."
          />
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {/* Live f_NH3 percent */}
        <Stat
          label="Toxic Fraction (f_NH3)"
          value={tox.valid && tox.fNh3Pct !== null ? `${tox.fNh3Pct.toFixed(2)}%` : 'Check probe'}
          hint={
            tox.valid
              ? `At ${tempC!.toFixed(1)} °C, pH ${ph!.toFixed(2)}`
              : 'Needs valid Temp & pH'
          }
        />

        {/* Toxicity multiplier vs 25C / pH 7 */}
        <Stat
          label="Toxicity Multiplier"
          value={
            tox.valid && tox.multiplierVsBaseline !== null
              ? `${tox.multiplierVsBaseline.toFixed(1)}×`
              : '—'
          }
          hint="Compared to 25 °C / pH 7.0"
        />

        {/* Estimated NH3 mg/L as N (only when an estimate exists) */}
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              NH3 Concentration (as N)
            </span>
            <StatusChip
              tone={nh3Value !== null ? toneFromRiskLevel(risk) : 'unknown'}
              label={nh3Value !== null ? undefined : 'Needs feed data'}
            />
          </div>
          {nh3Value !== null ? (
            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                {nh3Value.toFixed(4)}
              </span>
              <span className="text-xs font-medium text-[var(--text-secondary)]">mg/L as N</span>
            </div>
          ) : (
            <span className="font-display text-base font-semibold text-[var(--text-secondary)]">
              needs feed data
            </span>
          )}
          <span className="text-xs text-[var(--text-secondary)]">
            ESTIMATE · Caution ≥ {species.nh3_caution} mg/L
          </span>
        </div>
      </div>
    </Card>
  );
};
