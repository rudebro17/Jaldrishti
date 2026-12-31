import React, { useMemo, useRef, useState } from 'react';
import type { Database } from 'firebase/database';
import type { Firestore } from 'firebase/firestore';
import {
  calculateDailyTanKg,
  calculateDeltaTanMgL,
  calculateFNh3,
  estimateAmmoniaFromFeed24h,
  formatTimestampIst,
  isValidDoMgL,
  isValidPh,
  isValidTempC,
  type Control,
  type FeedLog,
  type RelayState,
  type SensorFrame,
  type SpeciesProfile,
  type UserRole,
} from '@jaldrishti/core';
import {
  Button,
  Card,
  Dialog,
  EmptyState,
  ErrorState,
  ProvenanceBadge,
  Skeleton,
  Stat,
  StatusChip,
  toneFromRiskLevel,
} from '../components/kit/index.js';
import { ShowTheMaths } from '../components/feed/ShowTheMaths.js';
import { WhatIfCalculator } from '../components/feed/WhatIfCalculator.js';
import { logFeedEvent } from '../lib/firebase/firestore.js';

export interface FeedPageProps {
  nodeId: string;
  firestore: Firestore | null;
  rtdb: Database | null;
  userRole: UserRole | null;
  userEmail: string | null;
  defaultVolumeL: number;
  species: SpeciesProfile;
  sensors: SensorFrame | null;
  logs: ReadonlyArray<FeedLog>;
  logsLoading?: boolean;
  logsError?: Error | null;
  control: Control | null;
  relayState: RelayState | null;
  isDeviceOffline?: boolean;
  nowMs?: number;
}

export const FeedPage: React.FC<FeedPageProps> = ({
  nodeId,
  firestore,
  rtdb,
  userRole,
  userEmail,
  defaultVolumeL,
  species,
  sensors,
  logs,
  logsLoading = false,
  logsError = null,
  control,
  relayState,
  isDeviceOffline = false,
  nowMs = 0,
}) => {
  const canOperate = userRole === 'operator' || userRole === 'admin';

  const [feedGrams, setFeedGrams] = useState<string>('20');
  const [proteinPct, setProteinPct] = useState<string>('40');
  const [tankVolumeL, setTankVolumeL] = useState<string>(String(defaultVolumeL || 500));
  const [notes, setNotes] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [largeFeedConfirm, setLargeFeedConfirm] = useState<{ actuate: boolean } | null>(null);
  const [lastCommandId, setLastCommandId] = useState<string | null>(null);
  const [lastActionType, setLastActionType] = useState<'protect' | 'past' | null>(null);

  // Reuse single commandId per submission attempt so double-clicks / retries cannot duplicate
  const activeCommandIdRef = useRef<string | null>(null);

  const gNum = Number(feedGrams);
  const pNum = Number(proteinPct);
  const vNum = Number(tankVolumeL);
  const inputsValid =
    Number.isFinite(gNum) &&
    gNum > 0 &&
    gNum <= 50_000 &&
    Number.isFinite(pNum) &&
    pNum >= 0 &&
    pNum <= 100 &&
    Number.isFinite(vNum) &&
    vNum > 0;

  const previewTanKg = inputsValid ? calculateDailyTanKg(gNum, pNum) : 0;
  const previewDeltaTan = inputsValid ? calculateDeltaTanMgL(gNum, pNum, vNum) : 0;
  const isUnusuallyLarge = inputsValid && (gNum / vNum > 0.2 || previewDeltaTan > 5.0);

  const effTemp = sensors ? (sensors.temp_smoothed ?? sensors.temp_c) : null;
  const effPh = sensors ? (sensors.ph_smoothed ?? sensors.ph) : null;
  const effDo = sensors ? (sensors.do_smoothed ?? sensors.do_mg_l) : null;

  const liveFNh3 =
    isValidTempC(effTemp) && isValidPh(effPh) ? calculateFNh3(effTemp, effPh) : null;

  // 24h totals & retention-based NH3 estimate
  const refNow = nowMs || (logs[0]?.timestamp ?? 0);
  const logs24h = useMemo(
    () => logs.filter((l) => refNow === 0 || refNow - l.timestamp <= 86_400_000),
    [logs, refNow],
  );
  const total24hGrams = logs24h.reduce((acc, l) => acc + l.feed_grams, 0);
  const total24hDeltaTan = logs24h.reduce((acc, l) => acc + l.delta_tan_mg_l, 0);
  const avgProtein24h = logs24h[0]?.protein_pct ?? 40;

  const doSensorFitted = sensors?.do_sensor_fitted !== false;

  const est24h = estimateAmmoniaFromFeed24h({
    deltaTan24hMgL: total24hDeltaTan,
    tempC: effTemp,
    ph: effPh,
    doMgL: effDo,
    doSensorFitted,
    thresholds: species,
  });

  const postFeedRiskNote = useMemo(() => {
    const doLow = isValidDoMgL(effDo) && effDo < species.do_min + 0.5;
    const nh3High = est24h.riskLevel === 'danger' || est24h.riskLevel === 'lethal';
    if (doLow || nh3High) {
      return {
        tone: 'danger' as const,
        text: 'Elevated 3h post-feed risk: DO is near/below minimum or NH3 estimate is elevated. Keep air pump ON and delay next feed.',
      };
    }
    if (est24h.riskLevel === 'caution') {
      return {
        tone: 'caution' as const,
        text: 'Moderate 3h post-feed risk: respiration will dip DO over the next 1–3 h; monitor DO and NH3 closely.',
      };
    }
    if (est24h.riskLevel === 'unknown') {
      return {
        tone: 'unknown' as const,
        text: 'Post-feed 3h risk is unknown until valid Temp, pH, and 24h feed logs are present.',
      };
    }
    return {
      tone: 'optimal' as const,
      text: 'Low 3h post-feed risk at current DO and NH3 estimate; standard 45 min post-feed aeration recommended.',
    };
  }, [effDo, est24h.riskLevel, species.do_min]);

  const executeSubmit = async (actuate: boolean) => {
    if (submitting) return;
    setFormError(null);

    if (!canOperate) {
      setFormError('Operator or admin role required to log feed.');
      return;
    }
    if (!inputsValid) {
      setFormError('Enter valid feed grams (0–50000), protein % (0–100), and tank volume (>0).');
      return;
    }
    if (!firestore) {
      setFormError('Firestore is not connected.');
      return;
    }

    const commandId = activeCommandIdRef.current ?? `feed-${Date.now()}`;
    activeCommandIdRef.current = commandId;

    setSubmitting(true);
    try {
      await logFeedEvent(firestore, rtdb, {
        nodeId,
        feedGrams: gNum,
        proteinPct: pNum,
        tankVolumeL: vNum,
        notes,
        commandId,
        createdBy: userEmail ?? 'operator',
        actuate,
        currentControl: control,
      });
      setLastCommandId(commandId);
      setLastActionType(actuate ? 'protect' : 'past');
      activeCommandIdRef.current = null;
      setNotes('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to log feed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleActionClick = (actuate: boolean) => {
    if (!inputsValid) {
      setFormError('Enter valid feed grams (0–50000), protein % (0–100), and tank volume (>0).');
      return;
    }
    if (isUnusuallyLarge) {
      setLargeFeedConfirm({ actuate });
      return;
    }
    void executeSubmit(actuate);
  };

  const ackConfirmed = Boolean(lastCommandId && relayState?.ack_command_id === lastCommandId);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-xl font-bold text-[var(--text-primary)]">
            Feed Logger &amp; Ammonia Estimate
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Node <span className="font-semibold">{nodeId}</span> · Species: {species.name}
          </p>
        </div>
        <ProvenanceBadge kind="ESTIMATED" />
      </div>

      {!canOperate && (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2 text-xs text-[var(--text-secondary)]">
          Read-only access. Sign in as an <strong>operator</strong> or <strong>admin</strong> to
          log feed events.
        </div>
      )}

      {/* 24h Retention Estimate + 3h Post-Feed Risk Note */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card
          title="24h Retention-Based NH3 Estimate"
          subtitle="Calculated from 24h feed logs, DO retention assumption, Temp, and pH (never a direct probe measurement)."
          actions={<ProvenanceBadge kind="ESTIMATED" />}
        >
          <div className="flex items-center justify-between gap-3">
            <Stat
              label="Estimated NH3 (as N)"
              value={est24h.nh3EstMgL !== null ? est24h.nh3EstMgL.toFixed(4) : 'unknown'}
              unit={est24h.nh3EstMgL !== null ? 'mg/L as N' : undefined}
              hint={`24h feed: ${total24hGrams} g · ΔTAN load: ${total24hDeltaTan.toFixed(3)} mg/L`}
            />
            <StatusChip tone={toneFromRiskLevel(est24h.riskLevel)} />
          </div>
        </Card>

        <Card title="Post-Feed 3h Risk Note">
          <div className="flex flex-col gap-2">
            <StatusChip tone={postFeedRiskNote.tone} />
            <p className="text-xs leading-relaxed text-[var(--text-primary)]">
              {postFeedRiskNote.text}
            </p>
          </div>
        </Card>
      </div>

      {/* Feed Entry Form + Live Preview */}
      <Card
        title="Log Feed Event"
        subtitle="Log and protect pauses filter (900 s) + aerates (2700 s). Log past feed records history without actuating."
      >
        <div className="flex flex-col gap-4">
          {formError && <ErrorState title="Feed log error" message={formError} />}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
            <label className="flex flex-col gap-1 font-medium">
              Feed Weight (g)
              <input
                type="number"
                min={0.1}
                step="0.5"
                value={feedGrams}
                onChange={(e) => setFeedGrams(e.target.value)}
                disabled={!canOperate || submitting}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-sm tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1 font-medium">
              Protein (%)
              <input
                type="number"
                min={0}
                max={100}
                step="1"
                value={proteinPct}
                onChange={(e) => setProteinPct(e.target.value)}
                disabled={!canOperate || submitting}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-sm tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1 font-medium">
              Tank Volume (L)
              <input
                type="number"
                min={1}
                step="10"
                value={tankVolumeL}
                onChange={(e) => setTankVolumeL(e.target.value)}
                disabled={!canOperate || submitting}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-sm tabular-nums"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-xs font-medium">
            Notes (optional)
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={!canOperate || submitting}
              placeholder="e.g. Evening floating pellets"
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-sm"
            />
          </label>

          {/* Live Preview */}
          <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3 text-xs tabular-nums">
            <p className="font-medium text-[var(--text-primary)]">
              Live Preview: adds{' '}
              <strong>{(previewTanKg * 1000).toFixed(3)} g TAN</strong> ({previewDeltaTan.toFixed(3)}{' '}
              mg/L raw ΔTAN in {vNum || 0} L). Current toxic share{' '}
              <strong>{liveFNh3 !== null ? `${(liveFNh3 * 100).toFixed(2)}%` : 'unknown'}</strong>.
            </p>
            {isUnusuallyLarge && (
              <p className="mt-1 font-semibold text-[var(--status-caution-fg)]">
                Warning: unusually large feed relative to tank volume — confirmation required.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              loading={submitting}
              disabled={!canOperate || submitting}
              onClick={() => handleActionClick(true)}
            >
              Log and protect
            </Button>
            <Button
              variant="secondary"
              loading={submitting}
              disabled={!canOperate || submitting}
              onClick={() => handleActionClick(false)}
            >
              Log past feed
            </Button>

            {lastActionType === 'protect' && lastCommandId && (
              <StatusChip
                tone={ackConfirmed ? 'optimal' : isDeviceOffline ? 'offline' : 'caution'}
                label={
                  ackConfirmed
                    ? 'Device acknowledged'
                    : isDeviceOffline
                      ? 'Saved; device offline'
                      : 'Waiting for device ack'
                }
              />
            )}
            {lastActionType === 'past' && (
              <StatusChip tone="optimal" label="Past feed logged (no actuation)" />
            )}
          </div>
        </div>
      </Card>

      {/* Show the Maths */}
      <ShowTheMaths
        feedGrams24h={total24hGrams}
        proteinPct={avgProtein24h}
        tankVolumeL={vNum > 0 ? vNum : 500}
        deltaTan24hMgL={total24hDeltaTan}
        tempC={effTemp}
        ph={effPh}
        doMgL={effDo}
        species={species}
      />

      {/* What-If Calculator */}
      <WhatIfCalculator
        initialTempC={isValidTempC(effTemp) ? effTemp : 28}
        initialPh={isValidPh(effPh) ? effPh : 7.4}
        initialFeedG={inputsValid ? Math.min(500, Math.round(gNum)) : 20}
        tankVolumeL={vNum > 0 ? vNum : 500}
        doMgL={effDo}
        species={species}
      />

      {/* History (Last 10) */}
      <Card
        title="Recent Feed History (Last 10)"
        subtitle={`24h cumulative feed: ${total24hGrams} g`}
      >
        {logsError ? (
          <ErrorState title="Failed to load feed logs" message={logsError.message} />
        ) : logsLoading ? (
          <Skeleton className="h-32 w-full" />
        ) : logs.length === 0 ? (
          <EmptyState
            title="No feed logs yet"
            description="No feed entries recorded for this node. Missing feed logs keep the ammonia estimate as unknown."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  <th className="py-2 pr-3">Time (IST)</th>
                  <th className="py-2 pr-3">Feed</th>
                  <th className="py-2 pr-3">Protein</th>
                  <th className="py-2 pr-3">ΔTAN</th>
                  <th className="py-2">Notes</th>
                </tr>
              </thead>
              <tbody>
                {logs.slice(0, 10).map((item, idx) => (
                  <tr
                    key={`${item.timestamp}-${idx}`}
                    className="border-b border-[var(--border-subtle)] last:border-0"
                  >
                    <td className="py-2 pr-3 whitespace-nowrap">
                      {formatTimestampIst(item.timestamp)}
                    </td>
                    <td className="py-2 pr-3 font-semibold">{item.feed_grams} g</td>
                    <td className="py-2 pr-3">{item.protein_pct}%</td>
                    <td className="py-2 pr-3">{item.delta_tan_mg_l.toFixed(3)} mg/L</td>
                    <td className="py-2 text-[var(--text-secondary)]">{item.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Dialog
        open={largeFeedConfirm !== null}
        onClose={() => setLargeFeedConfirm(null)}
        title="Confirm Unusually Large Feed"
        description={`Logging ${gNum} g in ${vNum} L adds ${previewDeltaTan.toFixed(2)} mg/L raw TAN load.`}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setLargeFeedConfirm(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                const act = largeFeedConfirm?.actuate ?? false;
                setLargeFeedConfirm(null);
                void executeSubmit(act);
              }}
            >
              Confirm &amp; Log
            </Button>
          </>
        }
      >
        <p>Please double-check the feed weight and tank volume before saving.</p>
      </Dialog>
    </div>
  );
};
