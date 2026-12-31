import React from 'react';
import { AlertOctagon } from 'lucide-react';
import { Button } from './Button.js';

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title = 'Unable to load data',
  message,
  onRetry,
}) => {
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-2 rounded-lg border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-4 text-[var(--status-critical-fg)]"
    >
      <div className="flex items-center gap-2 font-display text-sm font-semibold">
        <AlertOctagon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{title}</span>
      </div>
      <p className="text-xs">{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
};
