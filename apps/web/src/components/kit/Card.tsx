import React from 'react';

export interface CardProps {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md';
}

export const Card: React.FC<CardProps> = ({
  title,
  subtitle,
  actions,
  children,
  className = '',
  padding = 'md',
}) => {
  const padClass = padding === 'none' ? '' : padding === 'sm' ? 'p-3' : 'p-4';

  return (
    <section
      className={`rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] ${className}`}
    >
      {(title || subtitle || actions) && (
        <header className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
          <div className="min-w-0">
            {title && (
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)] truncate">
                {title}
              </h3>
            )}
            {subtitle && (
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{subtitle}</p>
            )}
          </div>
          {actions && <div className="shrink-0">{actions}</div>}
        </header>
      )}
      <div className={padClass}>{children}</div>
    </section>
  );
};
