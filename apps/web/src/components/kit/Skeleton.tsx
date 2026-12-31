import React from 'react';

export interface SkeletonProps {
  className?: string;
  label?: string;
}

export const Skeleton: React.FC<SkeletonProps> = ({
  className = 'h-5 w-full',
  label = 'Loading content',
}) => {
  return (
    <div
      role="status"
      aria-label={label}
      className={`animate-pulse rounded bg-[var(--bg-surface-muted)] ${className}`}
    />
  );
};
