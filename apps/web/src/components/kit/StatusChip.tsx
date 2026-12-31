import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  OctagonAlert,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import type { RiskLevel } from '@jaldrishti/core';

export type StatusTone = 'optimal' | 'caution' | 'danger' | 'critical' | 'offline' | 'unknown';

export interface StatusChipProps {
  tone: StatusTone;
  label?: string;
  className?: string;
}

const TONE_CONFIG: Record<
  StatusTone,
  {
    defaultLabel: string;
    classes: string;
    Icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  }
> = {
  optimal: {
    defaultLabel: 'Optimal',
    classes:
      'bg-[var(--status-optimal-bg)] text-[var(--status-optimal-fg)] border-[var(--status-optimal-border)]',
    Icon: CheckCircle2,
  },
  caution: {
    defaultLabel: 'Caution',
    classes:
      'bg-[var(--status-caution-bg)] text-[var(--status-caution-fg)] border-[var(--status-caution-border)]',
    Icon: AlertTriangle,
  },
  danger: {
    defaultLabel: 'Danger',
    classes:
      'bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)] border-[var(--status-danger-border)]',
    Icon: ShieldAlert,
  },
  critical: {
    defaultLabel: 'Critical',
    classes:
      'bg-[var(--status-critical-bg)] text-[var(--status-critical-fg)] border-[var(--status-critical-border)]',
    Icon: OctagonAlert,
  },
  offline: {
    defaultLabel: 'Offline',
    classes:
      'bg-[var(--status-offline-bg)] text-[var(--status-offline-fg)] border-[var(--status-offline-border)]',
    Icon: WifiOff,
  },
  unknown: {
    defaultLabel: 'Unknown',
    classes:
      'bg-[var(--status-offline-bg)] text-[var(--status-offline-fg)] border-[var(--status-offline-border)]',
    Icon: HelpCircle,
  },
};

export function toneFromRiskLevel(risk: RiskLevel): StatusTone {
  switch (risk) {
    case 'safe':
      return 'optimal';
    case 'caution':
      return 'caution';
    case 'danger':
      return 'danger';
    case 'lethal':
      return 'critical';
    case 'unknown':
      return 'unknown';
  }
}

export const StatusChip: React.FC<StatusChipProps> = ({ tone, label, className = '' }) => {
  const cfg = TONE_CONFIG[tone];
  const Icon = cfg.Icon;
  const text = label ?? cfg.defaultLabel;

  return (
    <span
      role="status"
      data-status-tone={tone}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-tight ${cfg.classes} ${className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden={true} />
      <span>{text}</span>
    </span>
  );
};
