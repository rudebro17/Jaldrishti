import React from 'react';
import { Calculator, FlaskConical, Radio } from 'lucide-react';
import type { DataSource } from '@jaldrishti/core';

export type ProvenanceKind = 'LIVE' | 'SIMULATED' | 'ESTIMATED';

export interface ProvenanceBadgeProps {
  kind: ProvenanceKind;
  className?: string;
}

const PROVENANCE_CONFIG: Record<
  ProvenanceKind,
  {
    label: string;
    classes: string;
    Icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  }
> = {
  LIVE: {
    label: 'LIVE',
    classes: 'bg-[var(--brand-subtle)] text-[var(--brand-subtle-fg)] border-[var(--border-subtle)]',
    Icon: Radio,
  },
  SIMULATED: {
    label: 'SIMULATED',
    classes:
      'bg-[var(--status-caution-bg)] text-[var(--status-caution-fg)] border-[var(--status-caution-border)]',
    Icon: FlaskConical,
  },
  ESTIMATED: {
    label: 'ESTIMATED',
    classes: 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] border-[var(--border-subtle)]',
    Icon: Calculator,
  },
};

export function provenanceFromSource(source: DataSource): ProvenanceKind {
  return source === 'real' ? 'LIVE' : 'SIMULATED';
}

export const ProvenanceBadge: React.FC<ProvenanceBadgeProps> = ({ kind, className = '' }) => {
  const cfg = PROVENANCE_CONFIG[kind];
  const Icon = cfg.Icon;

  return (
    <span
      data-provenance={kind}
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wider uppercase ${cfg.classes} ${className}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden={true} />
      <span>{cfg.label}</span>
    </span>
  );
};
