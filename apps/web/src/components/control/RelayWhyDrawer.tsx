import React from 'react';
import type {
  ActiveConfig,
  MlLatest,
  RelayKey,
  RelayState,
  SensorFrame,
} from '@jaldrishti/core';
import { Drawer } from '../kit/Drawer.js';
import { StatusChip } from '../kit/StatusChip.js';

export interface RelayWhyDrawerProps {
  open: boolean;
  relayKey: RelayKey | null;
  relayState: RelayState | null;
  sensors: SensorFrame | null;
  config: ActiveConfig | null;
  ml: MlLatest | null;
  onClose: () => void;
}

const RELAY_NAMES: Record<RelayKey, string> = {
  heater: 'Heater Rod',
  air_pump: 'Air Pump',
  filter_pump: 'Filter Pump',
  grow_light: 'Grow Light',
};

export const RelayWhyDrawer: React.FC<RelayWhyDrawerProps> = ({
  open,
  relayKey,
  relayState,
  sensors,
  config,
  ml,
  onClose,
}) => {
  if (!relayKey) return null;

  const isOn = relayState?.relays[relayKey] === 1;
  const reason = relayState?.reason[relayKey];
  const th = config?.thresholds;

  return (
    <Drawer open={open} onClose={onClose} title={`Why is ${RELAY_NAMES[relayKey]} ${isOn ? 'ON' : 'OFF'}?`}>
      <div className="flex flex-col gap-4 text-xs">
        <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[var(--text-primary)]">Deciding Rule</span>
            <StatusChip tone={isOn ? 'optimal' : 'offline'} label={isOn ? 'ON' : 'OFF'} />
          </div>
          <p className="mt-1.5 text-sm font-medium text-[var(--text-primary)]">
            {reason?.text ?? 'No reason reported'}
          </p>
          <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)]">
            Code: {reason?.code ?? 'UNKNOWN'}
          </p>
        </div>

        <div>
          <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] mb-2">
            Current Sensor Values
          </h3>
          <dl className="grid grid-cols-2 gap-2 rounded-md border border-[var(--border-subtle)] p-2.5 tabular-nums">
            <div>
              <dt className="text-[var(--text-secondary)]">Temp (smoothed)</dt>
              <dd className="font-semibold">
                {sensors?.temp_smoothed ?? sensors?.temp_c ?? 'Check probe'} °C
              </dd>
            </div>
            <div>
              <dt className="text-[var(--text-secondary)]">DO (smoothed)</dt>
              <dd className="font-semibold">
                {sensors?.do_smoothed ?? sensors?.do_mg_l ?? 'Check probe'} mg/L
              </dd>
            </div>
            <div>
              <dt className="text-[var(--text-secondary)]">pH (smoothed)</dt>
              <dd className="font-semibold">
                {sensors?.ph_smoothed ?? sensors?.ph ?? 'Check probe'}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--text-secondary)]">NH3 Estimate</dt>
              <dd className="font-semibold">
                {ml?.nh3_mg_l !== null && ml?.nh3_mg_l !== undefined
                  ? `${ml.nh3_mg_l.toFixed(4)} mg/L`
                  : 'Needs feed data'}
              </dd>
            </div>
          </dl>
        </div>

        {th && config && (
          <div>
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] mb-2">
              Active Thresholds ({config.species_id})
            </h3>
            <dl className="grid grid-cols-2 gap-2 rounded-md border border-[var(--border-subtle)] p-2.5 tabular-nums">
              <div>
                <dt className="text-[var(--text-secondary)]">Temp min / max</dt>
                <dd className="font-semibold">
                  {th.temp_min}–{th.temp_max} °C (hyst {th.temp_hyst})
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-secondary)]">DO min / crit</dt>
                <dd className="font-semibold">
                  {th.do_min} / {th.do_crit} mg/L (hyst {th.do_hyst})
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-secondary)]">NH3 max / lethal</dt>
                <dd className="font-semibold">
                  {th.nh3_max} / {th.nh3_lethal} mg/L
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-secondary)]">Light schedule (IST)</dt>
                <dd className="font-semibold">
                  {config.schedules.grow_light_on}–{config.schedules.grow_light_off}
                </dd>
              </div>
            </dl>
          </div>
        )}
      </div>
    </Drawer>
  );
};
