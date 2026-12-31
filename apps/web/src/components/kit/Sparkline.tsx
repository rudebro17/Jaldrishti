import React from 'react';

export interface SparklineProps {
  values: ReadonlyArray<number | null>;
  label: string;
  height?: number;
  width?: number;
}

export const Sparkline: React.FC<SparklineProps> = ({
  values,
  label,
  height = 36,
  width = 140,
}) => {
  const valid = values.filter((v): v is number => v !== null && Number.isFinite(v));

  if (valid.length < 2) {
    return (
      <div
        className="flex items-center justify-center rounded border border-dashed border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]"
        style={{ height }}
        aria-label={`${label}: insufficient data`}
      >
        No trend yet
      </div>
    );
  }

  const min = Math.min(...valid);
  const max = Math.max(...valid);
  const range = max - min || 1;
  const pad = 3;

  const points = valid
    .map((v, idx) => {
      const x = pad + (idx / (valid.length - 1)) * (width - pad * 2);
      const y = height - pad - ((v - min) / range) * (height - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full overflow-visible"
      style={{ height }}
      role="img"
      aria-label={label}
    >
      <polyline
        fill="none"
        stroke="var(--brand-primary)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
};
