import React from 'react';
import type { HealthScoreResult } from '@jaldrishti/core';
import { Card } from '../kit/Card.js';
import { StatusChip } from '../kit/StatusChip.js';

export interface HealthScoreCardProps {
  healthScore: HealthScoreResult;
}

const PARAM_LABELS: Record<string, string> = {
  temp_c: 'Temperature',
  do_mg_l: 'Dissolved Oxygen',
  ph: 'pH',
  tds_ppm: 'TDS',
  nh3_mg_l: 'NH3 Estimate',
};

export const HealthScoreCard: React.FC<HealthScoreCardProps> = ({ healthScore }) => {
  const { incomplete, score, cautionCount, dangerCount, criticalCount, breakdown } = healthScore;

  const tone = incomplete
    ? 'unknown'
    : score! >= 85
      ? 'optimal'
      : score! >= 60
        ? 'caution'
        : score! >= 35
          ? 'danger'
          : 'critical';

  return (
    <Card
      title="Tank Health Score"
      subtitle="100 minus 10 per Caution, 25 per Danger, 45 per Critical parameter."
      actions={
        <StatusChip
          tone={tone}
          label={incomplete ? 'Incomplete' : `${score} / 100`}
        />
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-display text-2xl font-bold text-[var(--text-primary)] tabular-nums">
            {incomplete ? 'Incomplete' : `${score}`}
            {!incomplete && (
              <span className="ml-1 text-xs font-medium text-[var(--text-secondary)]">/ 100</span>
            )}
          </span>
          <span className="text-xs text-[var(--text-secondary)] tabular-nums">
            Caution: {cautionCount} (-{cautionCount * 10}) · Danger: {dangerCount} (-
            {dangerCount * 25}) · Critical: {criticalCount} (-{criticalCount * 45})
          </span>
        </div>

        <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-5 text-xs">
          {breakdown.map((item) => (
            <li
              key={item.param}
              className="flex items-center justify-between rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2 py-1"
            >
              <span className="truncate text-[var(--text-secondary)]">
                {PARAM_LABELS[item.param] ?? item.param}
              </span>
              <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                {item.status === 'UNKNOWN'
                  ? 'UNK'
                  : item.penalty > 0
                    ? `-${item.penalty}`
                    : 'OK'}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
};
