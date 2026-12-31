import React from 'react';
import type { MlLatest, RelayState, SensorFrame, SpeciesProfile } from '@jaldrishti/core';
import {
  Card,
  EmptyState,
  Gauge,
  ProvenanceBadge,
  provenanceFromSource,
  Stat,
  StatusChip,
  toneFromRiskLevel,
} from '../components/kit/index.js';

export interface DashboardPageProps {
  nodeId: string;
  species: SpeciesProfile | null;
  sensors?: SensorFrame | null;
  ml?: MlLatest | null;
  relayState?: RelayState | null;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  nodeId,
  species,
  sensors = null,
  ml = null,
  relayState = null,
}) => {
  const sourceBadge = sensors ? provenanceFromSource(sensors.source) : undefined;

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
      </div>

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

        {sensors && species ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Gauge
              label="Temperature"
              value={sensors.temp_smoothed ?? sensors.temp_c}
              unit="°C"
              min={15}
              max={40}
              idealMin={species.temp_min}
              idealMax={species.temp_max}
              tone="optimal"
              provenance={sourceBadge}
            />
            <Gauge
              label="Dissolved Oxygen"
              value={sensors.do_smoothed ?? sensors.do_mg_l}
              unit="mg/L"
              min={0}
              max={12}
              idealMin={species.do_min}
              idealMax={species.do_ideal_max}
              tone="optimal"
              provenance={sourceBadge}
            />
            <Gauge
              label="pH"
              value={sensors.ph_smoothed ?? sensors.ph}
              unit="pH"
              min={4}
              max={10}
              idealMin={species.ph_min}
              idealMax={species.ph_max}
              decimals={2}
              tone="optimal"
              provenance={sourceBadge}
            />
            <Gauge
              label="TDS"
              value={sensors.tds_ppm}
              unit="ppm"
              min={0}
              max={1200}
              idealMin={100}
              idealMax={species.tds_max}
              decimals={0}
              tone="optimal"
              provenance={sourceBadge}
            />
          </div>
        ) : (
          <EmptyState
            title="Awaiting live telemetry"
            description="No sensor stream is connected yet. Sensor gauges for Temp, DO, pH, and TDS will appear here once Firebase RTDB telemetry is wired."
          />
        )}
      </section>

      {/* Band 2: PREDICT */}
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

        {ml ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <Card title="Virtual Ammonia (NH3 Estimate)">
              <div className="flex items-center justify-between gap-2">
                <Stat
                  label="Un-ionized NH3"
                  value={ml.nh3_mg_l !== null ? ml.nh3_mg_l.toFixed(4) : '—'}
                  unit="mg/L"
                  provenance="ESTIMATED"
                />
                <StatusChip tone={toneFromRiskLevel(ml.risk_level)} />
              </div>
            </Card>
            <Card title="1–3h DO Forecast">
              <div className="flex gap-6">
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
            </Card>
            <Card title="Probe Health">
              <StatusChip
                tone={ml.anomaly_flag ? 'danger' : 'optimal'}
                label={ml.anomaly_flag ? `Fault: ${ml.anomaly_sensor ?? 'sensor'}` : 'Probes nominal'}
              />
            </Card>
          </div>
        ) : (
          <EmptyState
            title="No ammonia estimate or forecast yet"
            description="Virtual NH3 (ESTIMATED) and 1–3h DO forecasts will populate here once the ML microservice is connected."
          />
        )}
      </section>

      {/* Band 3: ACT */}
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
                <div className="flex items-center justify-between">
                  <StatusChip
                    tone={relayState.relays[key] === 1 ? 'optimal' : 'offline'}
                    label={relayState.relays[key] === 1 ? 'ON' : 'OFF'}
                  />
                  <span className="text-xs text-[var(--text-secondary)]">
                    {relayState.reason[key].code}
                  </span>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <EmptyState
            title="Relay state unavailable"
            description="Four-channel relay states (Heater, Air Pump, Filter Pump, Grow Light) will appear here once device telemetry is connected."
          />
        )}
      </section>
    </div>
  );
};
