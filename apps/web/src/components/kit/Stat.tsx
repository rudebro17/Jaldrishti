import React from 'react';
import { ProvenanceBadge, type ProvenanceKind } from './ProvenanceBadge.js';

export interface StatProps {
  label: string;
  value: string;
  unit?: string;
  hint?: string;
  provenance?: ProvenanceKind;
  className?: string;
}

export const Stat: React.FC<StatProps> = ({
  label,
  value,
  unit,
  hint,
  provenance,
  className = '',
}) => {
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--text-secondary)]">{label}</span>
        {provenance && <ProvenanceBadge kind={provenance} />}
      </div>
      <div className="flex items-baseline gap-1.5">
        <span className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] tabular-nums">
          {value}
        </span>
        {unit && <span className="text-xs font-medium text-[var(--text-secondary)]">{unit}</span>}
      </div>
      {hint && <span className="text-xs text-[var(--text-secondary)]">{hint}</span>}
    </div>
  );
};
