import React from 'react';

export interface BrandLogoProps {
  compact?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false }) => {
  return (
    <span className="inline-flex items-center gap-2 select-none">
      <svg
        width="28"
        height="28"
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M16 3C16 3 6.5 13.6 6.5 19.8C6.5 25.05 10.75 29 16 29C21.25 29 25.5 25.05 25.5 19.8C25.5 13.6 16 3 16 3Z"
          fill="var(--brand-primary)"
        />
        <path
          d="M10.2 19.5C11.7 17.3 13.7 16.2 16 16.2C18.3 16.2 20.3 17.3 21.8 19.5C20.3 21.7 18.3 22.8 16 22.8C13.7 22.8 11.7 21.7 10.2 19.5Z"
          stroke="var(--brand-primary-fg)"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="16" cy="19.5" r="1.9" fill="var(--brand-primary-fg)" />
      </svg>
      <span className="flex flex-col leading-none">
        <span className="font-display text-base font-bold tracking-tight text-[var(--text-primary)]">
          JalDrishti
        </span>
        {!compact && (
          <span className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
            Sense · Predict · Act
          </span>
        )}
      </span>
    </span>
  );
};
