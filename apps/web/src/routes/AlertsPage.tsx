import React, { useMemo, useState } from 'react';
import type { Firestore } from 'firebase/firestore';
import {
  formatTimestampIst,
  type AuditSource,
  type RelayKey,
  type UserRole,
} from '@jaldrishti/core';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
  StatusChip,
  type StatusTone,
} from '../components/kit/index.js';
import {
  acknowledgeAlert,
  type AlertRecord,
  type AuditRecord,
} from '../lib/firebase/firestore.js';
import { playAlertSiren, requestBrowserNotificationPermission } from '../lib/sound.js';

export interface AlertsPageProps {
  nodeId: string;
  firestore: Firestore | null;
  userRole: UserRole | null;
  alerts: ReadonlyArray<AlertRecord>;
  audit: ReadonlyArray<AuditRecord>;
  loading?: boolean;
  error?: Error | null;
  soundEnabled: boolean;
  soundMuted: boolean;
  onEnableSound: () => void;
  onToggleMute: () => void;
}

function severityToTone(sev: AlertRecord['severity']): StatusTone {
  switch (sev) {
    case 'caution':
      return 'caution';
    case 'danger':
      return 'danger';
    case 'critical':
      return 'critical';
    case 'probe_fault':
      return 'critical';
  }
}

export function buildAuditCsv(entries: ReadonlyArray<AuditRecord>): string {
  const header = 'timestamp_ist,relay,prev_state,new_state,source,reason_code,reason,cooldown_overridden';
  const rows = entries.map((e) => {
    const ts = formatTimestampIst(e.timestamp).replaceAll(',', '');
    const reason = `"${e.reason.replaceAll('"', '""')}"`;
    return [
      ts,
      e.relay,
      e.prev_state,
      e.new_state,
      e.source,
      e.reason_code,
      reason,
      e.cooldown_overridden ? 'true' : 'false',
    ].join(',');
  });
  return [header, ...rows].join('\n');
}

export const AlertsPage: React.FC<AlertsPageProps> = ({
  nodeId,
  firestore,
  userRole,
  alerts,
  audit,
  loading = false,
  error = null,
  soundEnabled,
  soundMuted,
  onEnableSound,
  onToggleMute,
}) => {
  const canAck = userRole === 'operator' || userRole === 'admin';
  const [ackError, setAckError] = useState<string | null>(null);
  const [ackingId, setAckingId] = useState<string | null>(null);

  const [notifStatus, setNotifStatus] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported',
  );

  // Audit filters & expanded snapshot
  const [relayFilter, setRelayFilter] = useState<'all' | RelayKey>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | AuditSource>('all');
  const [searchText, setSearchText] = useState<string>('');
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);

  const filteredAudit = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return audit.filter((entry) => {
      if (relayFilter !== 'all' && entry.relay !== relayFilter) return false;
      if (sourceFilter !== 'all' && entry.source !== sourceFilter) return false;
      if (
        q &&
        !entry.reason.toLowerCase().includes(q) &&
        !entry.reason_code.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [audit, relayFilter, sourceFilter, searchText]);

  const handleAcknowledge = async (alertId: string) => {
    if (!canAck || !firestore) return;
    setAckError(null);
    setAckingId(alertId);
    try {
      await acknowledgeAlert(firestore, nodeId, alertId);
    } catch (err) {
      setAckError(err instanceof Error ? err.message : 'Failed to acknowledge alert.');
    } finally {
      setAckingId(null);
    }
  };

  const handleRequestNotifications = async () => {
    const res = await requestBrowserNotificationPermission();
    setNotifStatus(res);
  };

  const handleExportCsv = () => {
    const csv = buildAuditCsv(filteredAudit);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jaldrishti-${nodeId}-audit.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-xl font-bold text-[var(--text-primary)]">
            Alerts &amp; Action Audit
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Node <span className="font-semibold">{nodeId}</span> · Acknowledging an alert marks
            it read without silencing a continuing critical condition.
          </p>
        </div>
      </div>

      {/* Sound & Browser Notification Controls */}
      <Card
        title="Notification Channels"
        subtitle="Browser notifications require this app tab to remain open. Telegram alerts work even when the browser is closed."
      >
        <div className="flex flex-wrap items-center gap-2">
          {!soundEnabled ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                onEnableSound();
                playAlertSiren(false);
              }}
            >
              Enable Sound Siren
            </Button>
          ) : (
            <Button variant="secondary" size="sm" onClick={onToggleMute}>
              {soundMuted ? 'Unmute Siren' : 'Mute Siren'}
            </Button>
          )}

          <Button variant="secondary" size="sm" onClick={handleRequestNotifications}>
            Browser Notifications ({notifStatus})
          </Button>
        </div>
      </Card>

      {/* Alerts List */}
      <Card title="Active & Recent Alerts">
        {ackError && <ErrorState title="Acknowledge failed" message={ackError} />}
        {error ? (
          <ErrorState title="Failed to load alerts" message={error.message} />
        ) : loading ? (
          <Skeleton className="h-32 w-full" />
        ) : alerts.length === 0 ? (
          <EmptyState
            title="No alerts recorded"
            description="All monitored parameters and device heartbeats are within safe bounds."
          />
        ) : (
          <div className="flex flex-col gap-3">
            {alerts.map((alert) => (
              <div
                key={alert.id}
                className="flex flex-col gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusChip tone={severityToTone(alert.severity)} label={alert.severity} />
                    <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                      {alert.parameter}
                    </span>
                    <span className="text-xs text-[var(--text-secondary)]">
                      {alert.deviation_text}
                    </span>
                  </div>
                  <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                    {formatTimestampIst(alert.timestamp)} IST
                  </span>
                </div>

                <p className="text-xs leading-relaxed text-[var(--text-primary)]">
                  {alert.message}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                  <span>
                    Channels:{' '}
                    {alert.channels_sent.length > 0 ? alert.channels_sent.join(', ') : 'in_app'}
                  </span>
                  {alert.acknowledged ? (
                    <StatusChip tone="optimal" label="Acknowledged" />
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={!canAck || ackingId === alert.id}
                      loading={ackingId === alert.id}
                      onClick={() => handleAcknowledge(alert.id)}
                    >
                      Acknowledge
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Searchable Action Audit Trail */}
      <Card
        title="Relay Action Audit Trail"
        subtitle="Audit entries are created by the backend service from device events — browsers cannot forge audit entries."
        actions={
          <Button
            variant="secondary"
            size="sm"
            disabled={filteredAudit.length === 0}
            onClick={handleExportCsv}
          >
            Export CSV
          </Button>
        }
      >
        <div className="mb-3 flex flex-wrap gap-2 text-xs">
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search reason or code..."
            aria-label="Search audit trail"
            className="min-w-[180px] flex-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs"
          />
          <select
            aria-label="Filter by relay"
            value={relayFilter}
            onChange={(e) => setRelayFilter(e.target.value as 'all' | RelayKey)}
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs"
          >
            <option value="all">All relays</option>
            <option value="heater">Heater</option>
            <option value="air_pump">Air Pump</option>
            <option value="filter_pump">Filter Pump</option>
            <option value="grow_light">Grow Light</option>
          </select>
          <select
            aria-label="Filter by source"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as 'all' | AuditSource)}
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs"
          >
            <option value="all">All sources</option>
            <option value="AUTO_RULE">AUTO_RULE</option>
            <option value="AUTO_ML">AUTO_ML</option>
            <option value="MANUAL">MANUAL</option>
            <option value="FEED_TIMER">FEED_TIMER</option>
            <option value="FAILSAFE">FAILSAFE</option>
          </select>
        </div>

        {filteredAudit.length === 0 ? (
          <EmptyState
            title="No matching audit entries"
            description="Relay state transitions pushed by the device and migrated by the tick worker will appear here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  <th className="py-2 pr-3">Time (IST)</th>
                  <th className="py-2 pr-3">Relay</th>
                  <th className="py-2 pr-3">Change</th>
                  <th className="py-2 pr-3">Source</th>
                  <th className="py-2 pr-3">Reason</th>
                  <th className="py-2">Snapshot</th>
                </tr>
              </thead>
              <tbody>
                {filteredAudit.map((entry) => {
                  const isExpanded = expandedAuditId === entry.id;
                  return (
                    <React.Fragment key={entry.id}>
                      <tr className="border-b border-[var(--border-subtle)]">
                        <td className="py-2 pr-3 whitespace-nowrap">
                          {formatTimestampIst(entry.timestamp)}
                        </td>
                        <td className="py-2 pr-3 font-semibold">{entry.relay}</td>
                        <td className="py-2 pr-3 whitespace-nowrap">
                          {entry.prev_state === 1 ? 'ON' : 'OFF'} →{' '}
                          {entry.new_state === 1 ? 'ON' : 'OFF'}
                        </td>
                        <td className="py-2 pr-3">
                          <StatusChip
                            tone={entry.source === 'FAILSAFE' ? 'caution' : 'optimal'}
                            label={entry.source}
                          />
                        </td>
                        <td className="py-2 pr-3">{entry.reason}</td>
                        <td className="py-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setExpandedAuditId(isExpanded ? null : entry.id)
                            }
                          >
                            {isExpanded ? 'Hide' : 'View'}
                          </Button>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]">
                          <td colSpan={6} className="p-2.5 font-mono text-[11px]">
                            {JSON.stringify(entry.sensor_snapshot)}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
};
