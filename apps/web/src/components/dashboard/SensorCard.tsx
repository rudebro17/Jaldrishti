import React from 'react';
import { ArrowDown, ArrowRight, ArrowUp } from 'lucide-react';
import { ProvenanceBadge, type ProvenanceKind } from '../kit/ProvenanceBadge.js';
import { Sparkline } from '../kit/Sparkline.js';
import { StatusChip, type StatusTone } from '../kit/StatusChip.js';
import { InfoPopover } from './InfoPopover.js';
import type { TrendDirection } from '../../hooks/useSensors.js';

export interface SensorCardProps {
  label: string;
  smoothedValue: number | null;
  rawValue: number | null;
  unit: string;
  decimals?: number;
  min: number;
  max: number;
  idealMin: number;
  idealMax: number;
  valid: boolean;
  tone: StatusTone;
  statusLabel: string;
  historyValues: ReadonlyArray<number | null>;
  trend: TrendDirection;
  updatedAgo: string;
  provenance?: ProvenanceKind;
  infoBody: string;
  notFittedLabel?: string;
}

const TrendIcon: React.FC<{ trend: TrendDirection }> = ({ trend }) => {
  if (trend === 'up') {
    return <ArrowUp className="h-3.5 w-3.5 text-[var(--text-primary)]" aria-label="Trending up" />;
  }
  if (trend === 'down') {
    return (
      <ArrowDown className="h-3.5 w-3.5 text-[var(--text-primary)]" aria-label="Trending down" />
    );
  }
  return <ArrowRight className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-label="Steady" />;
};

export const SensorCard: React.FC<SensorCardProps> = ({
  label,
  smoothedValue,
  rawValue,
  unit,
  decimals = 1,
  min,
  max,
  idealMin,
  idealMax,
  valid,
  tone,
  statusLabel,
  historyValues,
  trend,
  updatedAgo,
  provenance,
  infoBody,
  notFittedLabel,
}) => {
  const span = Math.max(max - min, 0.0001);
  const clampPct = (v: number) => Math.max(0, Math.min(100, ((v - min) / span) * 100));
  const idealStartPct = clampPct(idealMin);
  const idealWidthPct = Math.max(0, clampPct(idealMax) - idealStartPct);

  const displayNumber =
    valid && smoothedValue !== null && Number.isFinite(smoothedValue)
      ? smoothedValue.toFixed(decimals)
      : null;

  const markerPct =
    valid && smoothedValue !== null && Number.isFinite(smoothedValue)
      ? clampPct(smoothedValue)
      : null;

  const rawText =
    valid && rawValue !== null && Number.isFinite(rawValue)
      ? `Raw ${rawValue.toFixed(decimals)} ${unit}`
      : null;

  return (
    <article
      aria-label={`${label} sensor card`}
      className="flex flex-col gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          {label}
        </span>
        <div className="flex items-center gap-1">
          {provenance && <ProvenanceBadge kind={provenance} />}
          <InfoPopover title={label} body={infoBody} />
        </div>
      </div>

      {/* Primary reading: smoothed large, raw small, or "Check probe" */}
      <div className="flex items-baseline justify-between gap-2">
        {displayNumber !== null ? (
          <div className="flex flex-col">
            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                {displayNumber}
              </span>
              <span className="text-xs font-medium text-[var(--text-secondary)]">{unit}</span>
            </div>
            {rawText && (
              <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                {rawText}
              </span>
            )}
          </div>
        ) : notFittedLabel ? (
          <span className="font-display text-sm font-semibold text-[var(--text-secondary)]">
            {notFittedLabel}
          </span>
        ) : (
          <span className="font-display text-lg font-bold text-[var(--status-critical-fg)]">
            Check probe
          </span>
        )}
        <TrendIcon trend={trend} />
      </div>

      <StatusChip tone={tone} label={statusLabel} />

      {/* Gauge bar with active species ideal range */}
      <div className="flex flex-col gap-1">
        <div className="relative h-2.5 w-full overflow-hidden rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]">
          <div
            data-testid="gauge-ideal-zone"
            className="absolute inset-y-0 border-x border-[var(--status-optimal-border)] bg-[var(--status-optimal-bg)]"
            style={{ left: `${idealStartPct}%`, width: `${idealWidthPct}%` }}
            title={`Ideal: ${idealMin}–${idealMax} ${unit}`}
          />
          {markerPct !== null && (
            <div
              data-testid="gauge-marker"
              className="absolute top-0 bottom-0 w-1.5 -translate-x-1/2 rounded-full bg-[var(--text-primary)]"
              style={{ left: `${markerPct}%` }}
            />
          )}
        </div>
        <div className="flex items-center justify-between text-[10px] text-[var(--text-secondary)] tabular-nums">
          <span>
            {min} {unit}
          </span>
          <span>
            Ideal {idealMin}–{idealMax}
          </span>
          <span>
            {max} {unit}
          </span>
        </div>
      </div>

      {/* 10-minute in-memory sparkline + updated-ago */}
      <div className="flex flex-col gap-1 border-t border-[var(--border-subtle)] pt-2">
        <Sparkline values={historyValues} label={`${label} 10-minute trend`} height={30} />
        <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] tabular-nums">
          <span>10m window</span>
          <span>Updated {updatedAgo}</span>
        </div>
      </div>
    </article>
  );
};
