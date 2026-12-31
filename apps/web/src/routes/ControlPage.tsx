import React, { useState } from 'react';
import type { Database } from 'firebase/database';
import type {
  ActiveConfig,
  Control,
  MlLatest,
  RelayKey,
  RelayMap,
  RelayState,
  SensorFrame,
  UserRole,
} from '@jaldrishti/core';
import {
  Button,
  Card,
  Dialog,
  EmptyState,
  ErrorState,
  Skeleton,
  StatusChip,
  Toggle,
} from '../components/kit/index.js';
import { RelayWhyDrawer } from '../components/control/RelayWhyDrawer.js';
import { deriveCommandAckStatus } from '../hooks/useRelays.js';
import { updateGrowLightSchedule, writeControl } from '../lib/firebase/rtdb.js';

const RELAY_LABELS: Record<RelayKey, string> = {
  heater: 'Heater Rod',
  air_pump: 'Air Pump',
  filter_pump: 'Filter Pump',
  grow_light: 'Grow Light',
};

const RELAY_KEYS: ReadonlyArray<RelayKey> = ['heater', 'air_pump', 'filter_pump', 'grow_light'];

export interface ControlPageProps {
  nodeId: string;
  db: Database | null;
  userRole: UserRole | null;
  relayState: RelayState | null;
  control: Control | null;
  config: ActiveConfig | null;
  sensors: SensorFrame | null;
  ml: MlLatest | null;
  loading?: boolean;
  error?: Error | null;
  nowMs?: number;
}

export const ControlPage: React.FC<ControlPageProps> = ({
  nodeId,
  db,
  userRole,
  relayState,
  control,
  config,
  sensors,
  ml,
  loading = false,
  error = null,
  nowMs = 0,
}) => {
  const canCommand = userRole === 'operator' || userRole === 'admin';
  const isManual = control?.mode === 'MANUAL';

  const [pendingCmdId, setPendingCmdId] = useState<string | null>(null);
  const [sentAtMs, setSentAtMs] = useState<number | null>(null);
  const [cmdError, setCmdError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const [feedConfirmOpen, setFeedConfirmOpen] = useState(false);
  const [whyRelay, setWhyRelay] = useState<RelayKey | null>(null);

  const [lightOn, setLightOn] = useState(config?.schedules.grow_light_on ?? '06:00');
  const [lightOff, setLightOff] = useState(config?.schedules.grow_light_off ?? '18:00');
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [scheduleStatus, setScheduleStatus] = useState<string | null>(null);

  const ackStatus = deriveCommandAckStatus(
    pendingCmdId,
    sentAtMs,
    relayState?.ack_command_id,
    nowMs,
  );

  const manualRemainingS =
    isManual && control?.manual
      ? Math.max(0, Math.ceil((control.manual.expires_at_ms - nowMs) / 1000))
      : 0;

  const sendControl = async (nextControl: Control, commandId?: string) => {
    setCmdError(null);
    if (!db || !canCommand) {
      setCmdError('Operator or admin role required to send commands.');
      return;
    }
    setSending(true);
    try {
      await writeControl(db, nodeId, nextControl);
      if (commandId) {
        setPendingCmdId(commandId);
        setSentAtMs(Date.now());
      }
    } catch (err) {
      setCmdError(err instanceof Error ? err.message : 'Command failed.');
    } finally {
      setSending(false);
    }
  };

  const handleToggleMode = async (manualChecked: boolean) => {
    const issued = Date.now();
    const cmdId = `mode-${issued}`;
    if (manualChecked) {
      const baseRelays: RelayMap = relayState?.relays ?? {
        heater: 0,
        air_pump: 1,
        filter_pump: 1,
        grow_light: 0,
      };
      await sendControl(
        {
          mode: 'MANUAL',
          manual: {
            relays: baseRelays,
            command_id: cmdId,
            issued_at_ms: issued,
            expires_at_ms: issued + 600_000,
          },
        },
        cmdId,
      );
    } else {
      await sendControl({ mode: 'AUTO' });
    }
  };

  const handleToggleRelay = async (key: RelayKey, nextBit: 0 | 1) => {
    if (!isManual || !relayState) return;
    const issued = Date.now();
    const cmdId = `relay-${key}-${issued}`;
    const baseRelays: RelayMap = {
      ...(control?.manual?.relays ?? relayState.relays),
      [key]: nextBit,
    };
    await sendControl(
      {
        mode: 'MANUAL',
        manual: {
          relays: baseRelays,
          command_id: cmdId,
          issued_at_ms: issued,
          expires_at_ms: issued + 600_000,
        },
      },
      cmdId,
    );
  };

  const handleConfirmFeeding = async () => {
    const issued = Date.now();
    const cmdId = `feed-${issued}`;
    await sendControl(
      {
        mode: control?.mode ?? 'AUTO',
        manual: control?.manual,
        feed: {
          command_id: cmdId,
          issued_at_ms: issued,
          pause_s: 900,
          aeration_s: 2700,
        },
      },
      cmdId,
    );
    setFeedConfirmOpen(false);
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setScheduleStatus(null);
    setCmdError(null);
    if (!db || !config || !canCommand) {
      setCmdError('Cannot update schedule: operator/admin and active_config required.');
      return;
    }
    setScheduleSaving(true);
    try {
      await updateGrowLightSchedule(db, nodeId, config, lightOn, lightOff);
      setScheduleStatus(`Saved (${lightOn}–${lightOff} IST)`);
    } catch (err) {
      setCmdError(err instanceof Error ? err.message : 'Schedule update failed.');
    } finally {
      setScheduleSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-xl font-bold text-[var(--text-primary)]">
            Relays & Control
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Node <span className="font-semibold">{nodeId}</span> · Device owns relay state; web
            requests go through RTDB control.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {ackStatus === 'pending' && <StatusChip tone="caution" label="pending" />}
          {ackStatus === 'no_response' && <StatusChip tone="danger" label="no response" />}
          {ackStatus === 'acked' && <StatusChip tone="optimal" label="confirmed" />}
        </div>
      </div>

      {!canCommand && (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2 text-xs text-[var(--text-secondary)]">
          Read-only access. Sign in as an <strong>operator</strong> or <strong>admin</strong> to
          command relays or schedules.
        </div>
      )}

      {cmdError && <ErrorState title="Command failed" message={cmdError} />}
      {error && <ErrorState title="Relay telemetry error" message={error.message} />}

      {/* Master AUTO / MANUAL switch */}
      <Card
        title="Control Mode"
        subtitle="AUTO evaluates species safety rules + ML. MANUAL expires after 600 s or 60 s offline."
      >
        <div className="flex flex-col gap-3">
          <Toggle
            checked={isManual}
            onChange={handleToggleMode}
            disabled={!canCommand || sending || !relayState}
            label={isManual ? 'MANUAL OVERRIDE' : 'AUTO (Rules + ML)'}
            description={
              isManual && manualRemainingS > 0
                ? `Manual override expires in ${manualRemainingS} s`
                : 'Safety overrides (critical DO, probe fault, overheat) always stay active.'
            }
          />
          {isManual && (
            <div
              role="status"
              className="rounded-md border border-[var(--status-caution-border)] bg-[var(--status-caution-bg)] px-3 py-2 text-xs text-[var(--status-caution-fg)]"
            >
              Manual mode active — auto-reverts to local safety rules if Wi-Fi drops for 60 s or
              timer expires ({manualRemainingS} s left).
            </div>
          )}
        </div>
      </Card>

      {/* 4 Relay Tiles */}
      {loading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
        </div>
      ) : relayState ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {RELAY_KEYS.map((key) => {
            const confirmedOn = relayState.relays[key] === 1;
            const reason = relayState.reason[key];
            const manualRequested =
              isManual &&
              control?.manual &&
              nowMs < control.manual.expires_at_ms
                ? control.manual.relays[key]
                : null;
            const safetyOverrodeManual =
              manualRequested !== null && manualRequested !== relayState.relays[key];

            const cooldownS =
              key === 'heater'
                ? (config?.cooldowns.heater_min_s ?? 300)
                : key === 'air_pump'
                  ? (config?.cooldowns.air_pump_min_s ?? 300)
                  : 0;
            const cooldownLeftS =
              cooldownS > 0
                ? Math.max(
                    0,
                    Math.ceil(
                      (relayState.changed_at_ms[key] + cooldownS * 1000 - nowMs) / 1000,
                    ),
                  )
                : 0;

            return (
              <Card
                key={key}
                title={RELAY_LABELS[key]}
                actions={
                  <div className="flex items-center gap-2">
                    <StatusChip
                      tone={confirmedOn ? 'optimal' : 'offline'}
                      label={confirmedOn ? 'ON' : 'OFF'}
                    />
                    <Button variant="ghost" size="sm" onClick={() => setWhyRelay(key)}>
                      Why?
                    </Button>
                  </div>
                }
              >
                <div className="flex flex-col gap-2.5">
                  <p className="text-xs text-[var(--text-primary)]">{reason.text}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                    <span className="font-mono">{reason.code}</span>
                    {cooldownLeftS > 0 && (
                      <span className="tabular-nums">Cooldown: {cooldownLeftS}s left</span>
                    )}
                  </div>

                  {safetyOverrodeManual && (
                    <div className="rounded border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] px-2 py-1 text-[11px] font-medium text-[var(--status-critical-fg)]">
                      Safety rule overrode manual request
                    </div>
                  )}

                  <Toggle
                    checked={confirmedOn}
                    onChange={(next) => handleToggleRelay(key, next ? 1 : 0)}
                    disabled={!canCommand || !isManual || sending}
                    label={`Set ${RELAY_LABELS[key]}`}
                  />
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title="No relay state from device yet"
          description="Confirmed relay states will appear here once the simulator or ESP32 publishes to relay_state."
        />
      )}

      {/* Quick Actions: Feeding Now & Grow Light Schedule */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card
          title="Feeding Now"
          subtitle="Pauses filter pump for 15 min (900 s) and runs air pump for 45 min (2700 s)."
        >
          <Button
            variant="primary"
            disabled={!canCommand || sending}
            onClick={() => setFeedConfirmOpen(true)}
          >
            Feeding now
          </Button>
        </Card>

        <Card
          title="Grow Light Schedule (IST)"
          subtitle="Photoperiod ON/OFF hours in Asia/Kolkata."
        >
          <form onSubmit={handleSaveSchedule} className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-xs">
              ON (IST)
              <input
                type="time"
                value={lightOn}
                onChange={(e) => setLightOn(e.target.value)}
                disabled={!canCommand}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-sm"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              OFF (IST)
              <input
                type="time"
                value={lightOff}
                onChange={(e) => setLightOff(e.target.value)}
                disabled={!canCommand}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-sm"
              />
            </label>
            <Button
              type="submit"
              variant="secondary"
              size="sm"
              loading={scheduleSaving}
              disabled={!canCommand || !config}
            >
              Save Schedule
            </Button>
            {scheduleStatus && <StatusChip tone="optimal" label={scheduleStatus} />}
          </form>
        </Card>
      </div>

      <Dialog
        open={feedConfirmOpen}
        onClose={() => setFeedConfirmOpen(false)}
        title="Confirm Feeding Now"
        description="This sends a feed timer command to the tank controller: Filter Pump OFF for 900 s, Air Pump ON for 2700 s."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setFeedConfirmOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" loading={sending} onClick={handleConfirmFeeding}>
              Confirm Feeding
            </Button>
          </>
        }
      >
        <p>Start feeding timers on node {nodeId}?</p>
      </Dialog>

      <RelayWhyDrawer
        open={whyRelay !== null}
        relayKey={whyRelay}
        relayState={relayState}
        sensors={sensors}
        config={config}
        ml={ml}
        onClose={() => setWhyRelay(null)}
      />
    </div>
  );
};
