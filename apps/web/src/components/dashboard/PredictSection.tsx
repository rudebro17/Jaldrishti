import React from 'react';
import type { MlLatest, SpeciesProfile } from '@jaldrishti/core';
import { Card } from '../kit/Card.js';
import { EmptyState } from '../kit/EmptyState.js';
import { ProvenanceBadge } from '../kit/ProvenanceBadge.js';
import { Stat } from '../kit/Stat.js';
import { StatusChip, toneFromRiskLevel } from '../kit/StatusChip.js';

export interface PredictSectionProps {
  ml: MlLatest | null;
  doHistory: ReadonlyArray<number | null>;
  species: SpeciesProfile | null;
  nowMs?: number;
}

export const PredictSection: React.FC<PredictSectionProps> = ({
  ml,
  doHistory,
  species,
  nowMs = 0,
}) => {
  if (!ml) {
    return (
      <EmptyState
        title="No forecast or ML prediction yet"
        description="1–3h DO forecasts and ML anomaly flags will populate here once the ML microservice is connected."
      />
    );
  }

  const isExpired = nowMs > 0 && nowMs >= ml.valid_until_ms;
  const validHistory = doHistory.filter((v): v is number => v !== null && Number.isFinite(v));

  // Build SVG coordinates for recent DO + dashed forecast (1h, 3h)
  const chartW = 360;
  const chartH = 96;
  const pad = 10;
  const allVals = [
    ...validHistory,
    ...(ml.do_forecast_1h !== null ? [ml.do_forecast_1h] : []),
    ...(ml.do_forecast_3h !== null ? [ml.do_forecast_3h] : []),
    ...(species ? [species.do_min] : []),
  ];
  const minY = allVals.length ? Math.min(0, Math.floor(Math.min(...allVals) - 0.5)) : 0;
  const maxY = allVals.length ? Math.max(10, Math.ceil(Math.max(...allVals) + 0.5)) : 12;
  const spanY = Math.max(1, maxY - minY);
  const toY = (v: number) => chartH - pad - ((v - minY) / spanY) * (chartH - pad * 2);

  const histEndX = chartW * 0.55;
  const histPoints =
    validHistory.length >= 2
      ? validHistory
          .map((v, idx) => {
            const x = pad + (idx / (validHistory.length - 1)) * (histEndX - pad);
            return `${x.toFixed(1)},${toY(v).toFixed(1)}`;
          })
          .join(' ')
      : null;

  const lastDo = validHistory[validHistory.length - 1] ?? null;
  const forecastPoints: string[] = [];
  if (lastDo !== null) {
    forecastPoints.push(`${histEndX.toFixed(1)},${toY(lastDo).toFixed(1)}`);
  }
  if (ml.do_forecast_1h !== null) {
    forecastPoints.push(`${(chartW * 0.74).toFixed(1)},${toY(ml.do_forecast_1h).toFixed(1)}`);
  }
  if (ml.do_forecast_3h !== null) {
    forecastPoints.push(`${(chartW - pad).toFixed(1)},${toY(ml.do_forecast_3h).toFixed(1)}`);
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Probe Fault Badge */}
      {ml.anomaly_flag && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] px-4 py-2.5 text-xs text-[var(--status-critical-fg)]"
        >
          <div className="flex items-center gap-2 font-medium">
            <StatusChip tone="critical" label="Check Probe" />
            <span>
              <strong>{ml.anomaly_sensor ?? 'sensor'}</strong>: {ml.anomaly_reason}
            </span>
          </div>
          <span className="font-mono text-[11px]">{ml.model_version}</span>
        </div>
      )}

      {/* Early-Warning Banner */}
      {ml.forecast_alert && ml.forecast_message && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-2.5 text-xs text-[var(--status-danger-fg)]"
        >
          <div className="flex items-center gap-2 font-medium">
            <StatusChip tone="danger" label="Early Warning" />
            <span>{ml.forecast_message}</span>
          </div>
        </div>
      )}

      {/* Forecast Strip */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Card
          title="1–3h DO Forecast"
          actions={<ProvenanceBadge kind="ESTIMATED" />}
        >
          <div className="flex items-baseline gap-6">
            <Stat
              label="1h DO"
              value={ml.do_forecast_1h !== null ? ml.do_forecast_1h.toFixed(2) : '—'}
              unit="mg/L"
            />
            <Stat
              label="3h DO"
              value={ml.do_forecast_3h !== null ? ml.do_forecast_3h.toFixed(2) : '—'}
              unit="mg/L"
            />
          </div>
          {ml.forecast_message === 'insufficient data' && (
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Insufficient data (&lt; 30 min or relay transition in window).
            </p>
          )}
        </Card>

        <Card title="1h Temperature & NH3 Risk">
          <div className="flex items-center justify-between gap-2">
            <Stat
              label="1h Temp"
              value={ml.temp_forecast_1h !== null ? ml.temp_forecast_1h.toFixed(1) : '—'}
              unit="°C"
            />
            <StatusChip tone={toneFromRiskLevel(ml.risk_level)} />
          </div>
        </Card>

        <Card title="ML Model Status">
          <div className="flex flex-col gap-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[var(--text-secondary)]">Model version</span>
              <span className="font-mono font-semibold text-[var(--text-primary)]">
                {ml.model_version}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--text-secondary)]">Freshness</span>
              <StatusChip
                tone={isExpired ? 'offline' : 'optimal'}
                label={isExpired ? 'Expired ML' : 'Fresh'}
              />
            </div>
          </div>
        </Card>
      </div>

      {/* Dashed Forecast Line on DO Chart */}
      {(histPoints || forecastPoints.length >= 2) && (
        <Card
          title="Dissolved Oxygen Trajectory & 1–3h Forecast"
          subtitle="Solid: recent smoothed DO · Dashed: 1–3h projected DO"
          actions={<ProvenanceBadge kind="ESTIMATED" />}
        >
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="h-24 w-full overflow-visible"
            role="img"
            aria-label="DO trajectory and dashed 1 to 3 hour forecast chart"
          >
            {species && (
              <line
                x1={pad}
                x2={chartW - pad}
                y1={toY(species.do_min)}
                y2={toY(species.do_min)}
                stroke="var(--status-caution-border)"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            )}
            {histPoints && (
              <polyline
                fill="none"
                stroke="var(--brand-primary)"
                strokeWidth="2"
                points={histPoints}
              />
            )}
            {forecastPoints.length >= 2 && (
              <polyline
                data-testid="do-forecast-dashed"
                fill="none"
                stroke="var(--status-danger-fg)"
                strokeWidth="2"
                strokeDasharray="5 4"
                points={forecastPoints.join(' ')}
              />
            )}
          </svg>
        </Card>
      )}
    </div>
  );
};
