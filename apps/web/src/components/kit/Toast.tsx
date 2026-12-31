import React from 'react';
import { X } from 'lucide-react';
import { StatusChip, type StatusTone } from './StatusChip.js';

export interface ToastProps {
  tone: StatusTone;
  title: string;
  message?: string;
  onDismiss?: () => void;
}

export const Toast: React.FC<ToastProps> = ({ tone, title, message, onDismiss }) => {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-start justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-sm"
    >
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <StatusChip tone={tone} />
          <span className="text-sm font-semibold text-[var(--text-primary)]">{title}</span>
        </div>
        {message && <p className="text-xs text-[var(--text-secondary)]">{message}</p>}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};
