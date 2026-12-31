import React from 'react';
import { formatTimestampIst } from '@jaldrishti/core';
import { StatusChip } from './StatusChip.js';

export interface StaleOverlayProps {
  isStale: boolean;
  lastUpdatedMs: number | null;
  children: React.ReactNode;
}

export const StaleOverlay: React.FC<StaleOverlayProps> = ({
  isStale,
  lastUpdatedMs,
  children,
}) => {
  if (!isStale) {
    return <>{children}</>;
  }

  const timestampLabel =
    lastUpdatedMs !== null ? `Last updated ${formatTimestampIst(lastUpdatedMs)} IST` : 'Timestamp unavailable';

  return (
    <div className="relative" data-stale="true">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--status-caution-border)] bg-[var(--status-caution-bg)] px-3 py-1.5 text-xs text-[var(--status-caution-fg)]">
        <StatusChip tone="caution" label="Stale data" />
        <span className="tabular-nums font-medium">{timestampLabel}</span>
      </div>
      <div className="opacity-60">{children}</div>
    </div>
  );
};
