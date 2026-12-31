import React from 'react';
import type { Database } from 'firebase/database';
import {
  calculateHealthScore,
  evaluateParameter,
  type MlLatest,
  type RelayState,
  type SensorFrame,
  type SpeciesProfile,
  type UserRole,
} from '@jaldrishti/core';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  ProvenanceBadge,
  provenanceFromSource,
  Skeleton,
  StaleOverlay,
  StatusChip,
} from '../components/kit/index.js';
import {
  AmmoniaCard,
  DemoPanel,
  HealthScoreCard,
  SensorCard,
} from '../components/dashboard/index.js';
import { computeTrend, type SensorHistoryPoint } from '../hooks/useSensors.js';
import type { DeviceHealthSummary } from '../hooks/useDeviceStatus.js';
import type { SpeciesSyncState } from '../hooks/useNode.js';
import { evaluateSensorCard, formatUpdatedAgo } from '../lib/telemetry.js';

export interface DashboardPageProps {
  nodeId: string;
  species: SpeciesProfile | null;
  sensors?: SensorFrame | null;
  history?: ReadonlyArray<SensorHistoryPoint>;
  loading?: boolean;
  error?: Error | null;
  health?: DeviceHealthSummary;
  nowMs?: number;
  tdsBaselinePpm?: number;
  ml?: MlLatest | null;
  relayState?: RelayState | null;
  db?: Database | null;
  userRole?: UserRole | null;
  userEmail?: string | null;
  syncState?: SpeciesSyncState;
  onOpenAdminSpecies?: () => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  nodeId,
  species,
  sensors = null,
  history = [],
  loading = false,
  error = null,
  health,
  nowMs = 0,
  tdsBaselinePpm = 320,
  ml = null,
  relayState = null,
  db = null,
  userRole = null,
  userEmail = null,
  syncState = 'idle',
  onOpenAdminSpecies,
}) => {
  const isSimulated = sensors?.source === 'simulated';
  const sourceBadge = sensors ? provenanceFromSource(sensors.source) : undefined;
  const isOffline = health?.isOffline ?? false;
  const lastSeenMs = health?.lastSeenMs ?? sensors?.updated_at_ms ?? null;
  const updatedAgo = sensors
    ? formatUpdatedAgo(sensors.updated_at_ms, nowMs || sensors.updated_at_ms)
    : 'Never';

  const tempSeries = history.map((h) => h.temp_c);
  const doSeries = history.map((h) => h.do_mg_l);
  const phSeries = history.map((h) => h.ph);
  const tdsSeries = history.map((h) => h.tds_ppm);

  const effectiveTemp = sensors ? (sensors.temp_smoothed ?? sensors.temp_c) : null;
  const effectiveDo = sensors ? (sensors.do_smoothed ?? sensors.do_mg_l) : null;
  const effectivePh = sensors ? (sensors.ph_smoothed ?? sensors.ph) : null;
  const effectiveTds = sensors ? sensors.tds_ppm : null;

  const tempEval = species ? evaluateSensorCard('temp_c', effectiveTemp, species, tdsBaselinePpm) : null;
  const doEval = species ? evaluateSensorCard('do_mg_l', effectiveDo, species, tdsBaselinePpm) : null;
  const phEval = species ? evaluateSensorCard('ph', effectivePh, species, tdsBaselinePpm) : null;
  const tdsEval = species ? evaluateSensorCard('tds_ppm', effectiveTds, species, tdsBaselinePpm) : null;
  const nh3Eval =
    species && ml?.nh3_mg_l !== undefined && ml?.nh3_mg_l !== null
      ? evaluateParameter('nh3_mg_l', ml.nh3_mg_l, species, tdsBaselinePpm)
      : undefined;

  const healthScore =
    tempEval && doEval && phEval && tdsEval
      ? calculateHealthScore({
          temp_c: tempEval.evalResult,
          do_mg_l: doEval.evalResult,
          ph: phEval.evalResult,
          tds_ppm: tdsEval.evalResult,
          nh3_mg_l: nh3Eval,
        })
      : null;

  const showDemoPanel = nodeId === 'sim_tank' && userRole === 'operator';

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-xl font-bold text-[var(--text-primary)]">
            Tank Overview
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Node <span className="font-semibold">{nodeId}</span>
            {species ? ` · Species: ${species.name}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {syncState === 'waiting' && (
            <StatusChip tone="caution" label="Saved, waiting for tank" />
          )}
          {syncState === 'synced' && (
            <StatusChip tone="optimal" label="Synced to tank controller" />
          )}
          {userRole === 'admin' && onOpenAdminSpecies && (
            <Button variant="secondary" size="sm" onClick={onOpenAdminSpecies}>
              Custom Species
            </Button>
          )}
          {sourceBadge && <ProvenanceBadge kind={sourceBadge} />}
        </div>
      </div>

      {/* Unconfirmed species notice */}
      {species && !species.confirmed && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--status-caution-border)] bg-[var(--status-caution-bg)] px-3 py-2 text-xs text-[var(--status-caution-fg)]">
          <StatusChip tone="caution" label="Unconfirmed profile" />
          <span>Reference values: confirm with an expert</span>
        </div>
      )}

      {/* Simulated Telemetry Banner */}
      {isSimulated && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--status-caution-border)] bg-[var(--status-caution-bg)] px-4 py-2.5 text-xs text-[var(--status-caution-fg)]"
        >
          <div className="flex items-center gap-2 font-medium">
            <ProvenanceBadge kind="SIMULATED" />
            <span>
              Simulated telemetry active — readings on <strong>{nodeId}</strong> come from the
              software tank model, not physical probes.
            </span>
          </div>
        </div>
      )}

      {/* Operator-only Demo Panel on sim_tank */}
      {showDemoPanel && <DemoPanel db={db} operatorEmail={userEmail ?? 'operator'} />}

      {/* Band 1: SENSE */}
      <section aria-labelledby="band-sense" className="flex flex-col gap-3">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
          <h2
            id="band-sense"
            className="font-display text-sm font-bold uppercase tracking-wider text-[var(--brand-primary)]"
          >
            1. Sense
          </h2>
          {sourceBadge && <ProvenanceBadge kind={sourceBadge} />}
        </div>

        {error ? (
          <ErrorState title="Database connection error" message={error.message} />
        ) : loading ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Skeleton className="h-52 w-full" />
            <Skeleton className="h-52 w-full" />
            <Skeleton className="h-52 w-full" />
            <Skeleton className="h-52 w-full" />
          </div>
        ) : sensors && species && tempEval && doEval && phEval && tdsEval ? (
          <StaleOverlay isStale={isOffline} lastUpdatedMs={lastSeenMs}>
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <SensorCard
                  label="Temperature"
                  smoothedValue={sensors.temp_smoothed ?? sensors.temp_c}
                  rawValue={sensors.temp_c}
                  unit="°C"
                  decimals={1}
                  min={15}
                  max={40}
                  idealMin={species.temp_min}
                  idealMax={species.temp_max}
                  valid={tempEval.valid}
                  tone={tempEval.tone}
                  statusLabel={tempEval.evalResult.text}
                  historyValues={tempSeries}
                  trend={computeTrend(tempSeries, 0.1)}
                  updatedAgo={updatedAgo}
                  provenance={sourceBadge}
                  infoBody="Water temperature controls fish metabolism and how much oxygen water can hold. Sudden drops or overheating stress fish and spike ammonia toxicity."
                />

                <SensorCard
                  label="Dissolved Oxygen"
                  smoothedValue={sensors.do_smoothed ?? sensors.do_mg_l}
                  rawValue={sensors.do_mg_l}
                  unit="mg/L"
                  decimals={2}
                  min={0}
                  max={12}
                  idealMin={species.do_min}
                  idealMax={species.do_ideal_max}
                  valid={doEval.valid}
                  tone={doEval.tone}
                  statusLabel={doEval.evalResult.text}
                  historyValues={doSeries}
                  trend={computeTrend(doSeries, 0.1)}
                  updatedAgo={updatedAgo}
                  provenance={sourceBadge}
                  infoBody="Dissolved oxygen is the breathable oxygen available to fish and biofilter bacteria. Low DO can suffocate stock within hours, especially overnight or after feeding."
                />

                <SensorCard
                  label="pH"
                  smoothedValue={sensors.ph_smoothed ?? sensors.ph}
                  rawValue={sensors.ph}
                  unit="pH"
                  decimals={2}
                  min={4}
                  max={10}
                  idealMin={species.ph_min}
                  idealMax={species.ph_max}
                  valid={phEval.valid}
                  tone={phEval.tone}
                  statusLabel={phEval.evalResult.text}
                  historyValues={phSeries}
                  trend={computeTrend(phSeries, 0.03)}
                  updatedAgo={updatedAgo}
                  provenance={sourceBadge}
                  infoBody="pH measures how acidic or alkaline the water is on a 0–14 scale. Rising pH sharply multiplies the toxic un-ionized ammonia fraction even without new feed."
                />

                <SensorCard
                  label="TDS"
                  smoothedValue={sensors.tds_ppm}
                  rawValue={sensors.tds_ppm}
                  unit="ppm"
                  decimals={0}
                  min={0}
                  max={1200}
                  idealMin={100}
                  idealMax={species.tds_max}
                  valid={tdsEval.valid}
                  tone={tdsEval.tone}
                  statusLabel={tdsEval.evalResult.text}
                  historyValues={tdsSeries}
                  trend={computeTrend(tdsSeries, 5)}
                  updatedAgo={updatedAgo}
                  provenance={sourceBadge}
                  infoBody="Total Dissolved Solids tracks mineral and waste buildup relative to clean baseline water. Steady drift above baseline signals it is time for a partial water exchange."
                />
              </div>

              {healthScore && <HealthScoreCard healthScore={healthScore} />}
            </div>
          </StaleOverlay>
        ) : (
          <EmptyState
            title="Awaiting live telemetry"
            description="No sensor stream received for this node yet. Start the simulator or connect an ESP32 node to view live Temp, DO, pH, and TDS."
          />
        )}

        {/* Live Ammonia Toxicity Multiplier Card */}
        {sensors && species && (
          <AmmoniaCard tempC={effectiveTemp} ph={effectivePh} ml={ml} species={species} />
        )}
      </section>

      {/* Band 2: PREDICT (Honest empty state until Stage 7 ML service) */}
      <section aria-labelledby="band-predict" className="flex flex-col gap-3">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
          <h2
            id="band-predict"
            className="font-display text-sm font-bold uppercase tracking-wider text-[var(--brand-primary)]"
          >
            2. Predict
          </h2>
          <ProvenanceBadge kind="ESTIMATED" />
        </div>

        <EmptyState
          title="No forecast or ML prediction yet"
          description="1–3h DO forecasts and ML anomaly flags will populate here once the ML microservice is connected."
        />
      </section>

      {/* Band 3: ACT (Honest empty state until Stage 6 relay/rule integration) */}
      <section aria-labelledby="band-act" className="flex flex-col gap-3">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
          <h2
            id="band-act"
            className="font-display text-sm font-bold uppercase tracking-wider text-[var(--brand-primary)]"
          >
            3. Act
          </h2>
        </div>

        {relayState ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(['heater', 'air_pump', 'filter_pump', 'grow_light'] as const).map((key) => (
              <Card key={key} title={key.replace('_', ' ').toUpperCase()}>
                <div className="flex items-center justify-between gap-2">
                  <StatusChip
                    tone={relayState.relays[key] === 1 ? 'optimal' : 'offline'}
                    label={relayState.relays[key] === 1 ? 'ON' : 'OFF'}
                  />
                  <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                    {relayState.reason[key].code}
                  </span>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <EmptyState
            title="Relay state unavailable"
            description="Four-channel relay states (Heater, Air Pump, Filter Pump, Grow Light) will appear here once actuation is wired."
          />
        )}
      </section>
    </div>
  );
};
