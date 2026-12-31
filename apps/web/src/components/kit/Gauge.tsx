import React from 'react';
import { StatusChip, type StatusTone } from './StatusChip.js';
import { ProvenanceBadge, type ProvenanceKind } from './ProvenanceBadge.js';

export interface GaugeProps {
  label: string;
  value: number | null;
  unit: string;
  min: number;
  max: number;
  idealMin: number;
  idealMax: number;
  decimals?: number;
  tone: StatusTone;
  statusLabel?: string;
  provenance?: ProvenanceKind;
}

export const Gauge: React.FC<GaugeProps> = ({
  label,
  value,
  unit,
  min,
  max,
  idealMin,
  idealMax,
  decimals = 1,
  tone,
  statusLabel,
  provenance,
}) => {
  const span = Math.max(max - min, 0.0001);
  const clampPct = (v: number) => Math.max(0, Math.min(100, ((v - min) / span) * 100));

  const idealStartPct = clampPct(idealMin);
  const idealEndPct = clampPct(idealMax);
  const idealWidthPct = Math.max(0, idealEndPct - idealStartPct);

  const hasValidValue = value !== null && Number.isFinite(value);
  const markerPct = hasValidValue ? clampPct(value) : null;
  const displayValue = hasValidValue ? value.toFixed(decimals) : '—';

  return (
    <div
      className="flex flex-col gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
      aria-label={`${label} gauge`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          {label}
        </span>
        {provenance && <ProvenanceBadge kind={provenance} />}
      </div>

      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-1.5">
          <span className="font-display text-2xl font-bold text-[var(--text-primary)] tabular-nums">
            {displayValue}
          </span>
          <span className="text-xs font-medium text-[var(--text-secondary)]">{unit}</span>
        </div>
        <StatusChip tone={hasValidValue ? tone : 'offline'} label={hasValidValue ? statusLabel : 'No data'} />
      </div>

      <div className="relative h-3 w-full overflow-hidden rounded-full bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)]">
        {/* Ideal zone band */}
        <div
          data-testid="gauge-ideal-zone"
          className="absolute inset-y-0 bg-[var(--status-optimal-bg)] border-x border-[var(--status-optimal-border)]"
          style={{ left: `${idealStartPct}%`, width: `${idealWidthPct}%` }}
          title={`Ideal: ${idealMin}–${idealMax} ${unit}`}
        />
        {/* Current reading marker */}
        {markerPct !== null && (
          <div
            data-testid="gauge-marker"
            className="absolute top-0 bottom-0 w-1.5 -translate-x-1/2 rounded-full bg-[var(--text-primary)]"
            style={{ left: `${markerPct}%` }}
          />
        )}
      </div>

      <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] tabular-nums">
        <span>
          {min} {unit}
        </span>
        <span>
          Ideal {idealMin}–{idealMax} {unit}
        </span>
        <span>
          {max} {unit}
        </span>
      </div>
    </div>
  );
};
