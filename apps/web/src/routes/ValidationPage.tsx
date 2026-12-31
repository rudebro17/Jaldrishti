import React, { useMemo, useState } from 'react';
import type { Firestore } from 'firebase/firestore';
import {
  formatTimestampIst,
  isValidPh,
  isValidTempC,
  type DataSource,
  type FeedLog,
  type MlLatest,
  type SensorFrame,
  type UserRole,
} from '@jaldrishti/core';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
  Stat,
  StatusChip,
  Tabs,
} from '../components/kit/index.js';
import { saveCalibration, savePilotValidation } from '../lib/firebase/firestore.js';
import {
  buildValidationCsv,
  computeKitNh3FromSnapshot,
  computeValidationMetrics,
  convertTanToAsN,
  daysSinceCalibration,
  type CalibrationEntry,
  type KitBasis,
  type ValidationEntry,
} from '../lib/validation.js';

export interface ValidationPageProps {
  nodeId: string;
  firestore: Firestore | null;
  userRole: UserRole | null;
  userEmail: string | null;
  sensors: SensorFrame | null;
  ml: MlLatest | null;
  feedLogs: ReadonlyArray<FeedLog>;
  validations: ReadonlyArray<ValidationEntry>;
  calibrations: ReadonlyArray<CalibrationEntry>;
  loading?: boolean;
  error?: Error | null;
  isDeviceOffline?: boolean;
  nowMs?: number;
}

const PROBES: ReadonlyArray<CalibrationEntry['probe']> = ['pH', 'DO', 'TDS', 'Temp'];

export const ValidationPage: React.FC<ValidationPageProps> = ({
  nodeId,
  firestore,
  userRole,
  userEmail,
  sensors,
  ml,
  feedLogs,
  validations,
  calibrations,
  loading = false,
  error = null,
  isDeviceOffline = false,
  nowMs = 0,
}) => {
  const canValidate = userRole === 'operator' || userRole === 'admin';
  const isAdmin = userRole === 'admin';
  const [activeTab, setActiveTab] = useState('kit');

  // Test-kit form state
  const [tanReading, setTanReading] = useState('0.50');
  const [kitBrand, setKitBrand] = useState('API Freshwater Master Test Kit');
  const [kitBasis, setKitBasis] = useState<KitBasis>('as_N');
  const [kitNotes, setKitNotes] = useState('');
  const [kitSaving, setKitSaving] = useState(false);
  const [kitError, setKitError] = useState<string | null>(null);
  const [sourceView, setSourceView] = useState<DataSource>('real');

  // Calibration form state
  const [calProbe, setCalProbe] = useState<CalibrationEntry['probe']>('pH');
  const [calMethod, setCalMethod] = useState('2-point buffer (pH 4.00 & pH 7.00)');
  const [calBefore, setCalBefore] = useState('7.35');
  const [calAfter, setCalAfter] = useState('7.01');
  const [calDueDays, setCalDueDays] = useState('30');
  const [calSaving, setCalSaving] = useState(false);
  const [calError, setCalError] = useState<string | null>(null);

  const effTemp = sensors ? (sensors.temp_smoothed ?? sensors.temp_c) : null;
  const effPh = sensors ? (sensors.ph_smoothed ?? sensors.ph) : null;
  const snapshotValid = isValidTempC(effTemp) && isValidPh(effPh);
  const isStale = isDeviceOffline || !sensors || !snapshotValid;

  const filteredValidations = useMemo(
    () => validations.filter((v) => v.source === sourceView),
    [validations, sourceView],
  );
  const metrics = useMemo(
    () => computeValidationMetrics(validations, sourceView),
    [validations, sourceView],
  );

  const feed24hG = useMemo(() => {
    const refT = nowMs || (feedLogs[0]?.timestamp ?? 0);
    return feedLogs
      .filter((f) => refT === 0 || refT - f.timestamp <= 86_400_000)
      .reduce((acc, f) => acc + f.feed_grams, 0);
  }, [feedLogs, nowMs]);

  const handleSaveValidation = async (e: React.FormEvent) => {
    e.preventDefault();
    setKitError(null);
    if (!canValidate) {
      setKitError('Operator or admin role required to record test-kit validations.');
      return;
    }
    const rawVal = Number(tanReading);
    if (!Number.isFinite(rawVal) || rawVal < 0) {
      setKitError('Enter a valid non-negative TAN reading.');
      return;
    }
    if (isStale || !sensors || !snapshotValid) {
      setKitError('Blocked: live valid Temp and pH telemetry are required to compute kit NH3.');
      return;
    }
    if (!firestore) {
      setKitError('Firestore is not connected.');
      return;
    }

    const tanAsN = convertTanToAsN(rawVal, kitBasis);
    const kitNh3 = computeKitNh3FromSnapshot(tanAsN, effTemp!, effPh!);
    const predNh3 = ml?.nh3_mg_l ?? 0;
    const absErr = Math.abs(predNh3 - kitNh3);

    setKitSaving(true);
    try {
      await savePilotValidation(firestore, nodeId, {
        timestamp: Date.now(),
        source: sensors.source,
        kit_brand: kitBrand.trim() || 'Drop Test Kit',
        kit_tan_original: rawVal,
        kit_basis: kitBasis,
        kit_tan_mg_l: tanAsN,
        computed_kit_nh3_mg_l: kitNh3,
        system_predicted_nh3_mg_l: predNh3,
        absolute_error_mg_l: absErr,
        sensor_snapshot: {
          temp_c: effTemp,
          do_mg_l: sensors.do_smoothed ?? sensors.do_mg_l,
          ph: effPh,
          tds_ppm: sensors.tds_ppm,
        },
        feed_last_24h_g: feed24hG,
        notes: kitNotes.trim(),
      });
      setKitNotes('');
    } catch (err) {
      setKitError(err instanceof Error ? err.message : 'Failed to save validation.');
    } finally {
      setKitSaving(false);
    }
  };

  const handleSaveCalibration = async (e: React.FormEvent) => {
    e.preventDefault();
    setCalError(null);
    if (!isAdmin) {
      setCalError('Admin role required to log probe calibrations.');
      return;
    }
    if (!firestore) {
      setCalError('Firestore is not connected.');
      return;
    }
    setCalSaving(true);
    try {
      await saveCalibration(firestore, nodeId, {
        timestamp: Date.now(),
        probe: calProbe,
        method: calMethod.trim(),
        measured_before: Number(calBefore),
        measured_after: Number(calAfter),
        performed_by: userEmail ?? 'admin',
        next_due_days: Number(calDueDays) || 30,
      });
    } catch (err) {
      setCalError(err instanceof Error ? err.message : 'Failed to save calibration.');
    } finally {
      setCalSaving(false);
    }
  };

  const handleExportCsv = () => {
    const csv = buildValidationCsv(filteredValidations);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jaldrishti-${nodeId}-${sourceView}-validations.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Scatter plot scaling
  const maxAxis = Math.max(
    0.05,
    ...filteredValidations.map((v) => Math.max(v.computed_kit_nh3_mg_l, v.system_predicted_nh3_mg_l)),
  );

  const refNowMs = nowMs || 1_766_752_200_000;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-xl font-bold text-[var(--text-primary)]">
          Pilot Validation &amp; Probe Calibration
        </h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Node <span className="font-semibold">{nodeId}</span> · Real and simulated validations are
          tracked separately and never pooled.
        </p>
      </div>

      <Tabs
        activeId={activeTab}
        onChange={setActiveTab}
        items={[
          {
            id: 'kit',
            label: 'Test-Kit Validation',
            content: (
              <div className="flex flex-col gap-4">
                <Card
                  title="Log Manual Drop-Kit TAN Reading"
                  subtitle="Snapshots live sensors and ML NH3 prediction at entry time."
                >
                  <form onSubmit={handleSaveValidation} className="flex flex-col gap-3">
                    {isStale && (
                      <div
                        role="status"
                        className="rounded border border-[var(--status-caution-border)] bg-[var(--status-caution-bg)] px-3 py-2 text-xs text-[var(--status-caution-fg)]"
                      >
                        Stale or missing live Temp/pH telemetry — test-kit submission blocked until
                        fresh sensor snapshot is available.
                      </div>
                    )}
                    {kitError && <ErrorState title="Validation error" message={kitError} />}

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                      <label className="flex flex-col gap-1 font-medium">
                        Kit TAN Reading (mg/L)
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={tanReading}
                          onChange={(e) => setTanReading(e.target.value)}
                          disabled={!canValidate || kitSaving}
                          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-sm tabular-nums"
                        />
                      </label>
                      <label className="flex flex-col gap-1 font-medium">
                        Basis
                        <select
                          value={kitBasis}
                          onChange={(e) => setKitBasis(e.target.value as KitBasis)}
                          disabled={!canValidate || kitSaving}
                          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-sm"
                        >
                          <option value="as_N">as N (TAN-N)</option>
                          <option value="as_NH3">as NH3 (converted to as N)</option>
                        </select>
                      </label>
                      <label className="flex flex-col gap-1 font-medium">
                        Kit Brand
                        <input
                          type="text"
                          value={kitBrand}
                          onChange={(e) => setKitBrand(e.target.value)}
                          disabled={!canValidate || kitSaving}
                          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-sm"
                        />
                      </label>
                    </div>

                    <label className="flex flex-col gap-1 text-xs font-medium">
                      Notes
                      <input
                        type="text"
                        value={kitNotes}
                        onChange={(e) => setKitNotes(e.target.value)}
                        disabled={!canValidate || kitSaving}
                        placeholder="e.g. Tested 2h after morning feed"
                        className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-sm"
                      />
                    </label>

                    <div className="flex items-center gap-2">
                      <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        loading={kitSaving}
                        disabled={!canValidate || isStale || kitSaving}
                      >
                        Save Validation Entry
                      </Button>
                    </div>
                  </form>
                </Card>

                {/* Metrics & Source Filter (Real vs Simulated never pooled) */}
                <Card
                  title="Validation Accuracy Summary"
                  actions={
                    <div className="flex items-center gap-2">
                      <select
                        aria-label="Validation data source"
                        value={sourceView}
                        onChange={(e) => setSourceView(e.target.value as DataSource)}
                        className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-xs"
                      >
                        <option value="real">Real Tank Only</option>
                        <option value="simulated">Simulated Only</option>
                      </select>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={filteredValidations.length === 0}
                        onClick={handleExportCsv}
                      >
                        Export Training CSV
                      </Button>
                    </div>
                  }
                >
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 mb-4">
                    <Stat label="Readings (n)" value={String(metrics.n)} />
                    <Stat
                      label="Mean Absolute Error (MAE)"
                      value={metrics.sufficient && metrics.mae !== null ? metrics.mae.toFixed(5) : 'not enough readings'}
                      unit={metrics.sufficient ? 'mg/L as N' : undefined}
                      hint={metrics.sufficient ? undefined : 'Requires n >= 5 readings'}
                    />
                    <Stat
                      label="Mean Bias (Pred - Kit)"
                      value={metrics.sufficient && metrics.bias !== null ? metrics.bias.toFixed(5) : 'not enough readings'}
                      unit={metrics.sufficient ? 'mg/L as N' : undefined}
                    />
                  </div>

                  {error ? (
                    <ErrorState title="Failed to load validations" message={error.message} />
                  ) : loading ? (
                    <Skeleton className="h-32 w-full" />
                  ) : filteredValidations.length === 0 ? (
                    <EmptyState
                      title={`No ${sourceView} validation entries yet`}
                      description="Log manual drop-kit readings to compare predicted NH3 against test-kit measurements."
                    />
                  ) : (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                      <div className="lg:col-span-2 overflow-x-auto">
                        <table className="w-full text-left text-xs tabular-nums">
                          <thead>
                            <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                              <th className="py-2 pr-2">Time (IST)</th>
                              <th className="py-2 pr-2">Kit TAN</th>
                              <th className="py-2 pr-2">Kit NH3</th>
                              <th className="py-2 pr-2">Pred NH3</th>
                              <th className="py-2">Abs Error</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredValidations.map((v, idx) => (
                              <tr key={v.id ?? idx} className="border-b border-[var(--border-subtle)]">
                                <td className="py-1.5 pr-2 whitespace-nowrap">
                                  {formatTimestampIst(v.timestamp)}
                                </td>
                                <td className="py-1.5 pr-2">
                                  {v.kit_tan_original} ({v.kit_basis}) → {v.kit_tan_mg_l.toFixed(3)} as N
                                </td>
                                <td className="py-1.5 pr-2">{v.computed_kit_nh3_mg_l.toFixed(4)}</td>
                                <td className="py-1.5 pr-2">{v.system_predicted_nh3_mg_l.toFixed(4)}</td>
                                <td className="py-1.5 font-semibold">{v.absolute_error_mg_l.toFixed(4)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Predicted vs Kit Scatter */}
                      <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3">
                        <p className="mb-2 text-xs font-semibold text-[var(--text-primary)]">
                          Predicted vs Kit NH3 (1:1 line)
                        </p>
                        <svg viewBox="0 0 160 160" className="h-40 w-full" role="img" aria-label="Predicted versus kit NH3 scatter plot">
                          <line x1="15" y1="145" x2="145" y2="15" stroke="var(--border-strong)" strokeDasharray="3 3" />
                          {filteredValidations.map((v, i) => {
                            const x = 15 + (v.computed_kit_nh3_mg_l / maxAxis) * 130;
                            const y = 145 - (v.system_predicted_nh3_mg_l / maxAxis) * 130;
                            return <circle key={v.id ?? i} cx={x} cy={y} r="3.5" fill="var(--brand-primary)" />;
                          })}
                        </svg>
                      </div>
                    </div>
                  )}
                </Card>
              </div>
            ),
          },
          {
            id: 'calibration',
            label: 'Probe Calibration Log',
            content: (
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {PROBES.map((probe) => {
                    const latest = calibrations.find((c) => c.probe === probe);
                    const days = latest ? daysSinceCalibration(latest.timestamp, refNowMs) : null;
                    const overdue = days !== null && days > 30;
                    return (
                      <Card key={probe} title={`${probe} Probe`}>
                        {latest ? (
                          <div className="flex flex-col gap-1.5 text-xs">
                            <StatusChip
                              tone={overdue ? 'caution' : 'optimal'}
                              label={overdue ? `${days}d ago (>30d)` : `${days}d ago`}
                            />
                            <span className="text-[var(--text-secondary)]">{latest.method}</span>
                            <span className="tabular-nums">
                              {latest.measured_before} → {latest.measured_after}
                            </span>
                          </div>
                        ) : (
                          <StatusChip tone="unknown" label="No log yet" />
                        )}
                      </Card>
                    );
                  })}
                </div>

                <Card title="Record Probe Calibration (Admin Only)">
                  <form onSubmit={handleSaveCalibration} className="flex flex-col gap-3">
                    {calError && <ErrorState title="Calibration error" message={calError} />}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 text-xs">
                      <label className="flex flex-col gap-1 font-medium">
                        Probe
                        <select
                          value={calProbe}
                          onChange={(e) => setCalProbe(e.target.value as CalibrationEntry['probe'])}
                          disabled={!isAdmin || calSaving}
                          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-sm"
                        >
                          {PROBES.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex flex-col gap-1 font-medium">
                        Measured Before
                        <input
                          type="number"
                          step="0.01"
                          value={calBefore}
                          onChange={(e) => setCalBefore(e.target.value)}
                          disabled={!isAdmin || calSaving}
                          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-sm tabular-nums"
                        />
                      </label>
                      <label className="flex flex-col gap-1 font-medium">
                        Measured After
                        <input
                          type="number"
                          step="0.01"
                          value={calAfter}
                          onChange={(e) => setCalAfter(e.target.value)}
                          disabled={!isAdmin || calSaving}
                          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-sm tabular-nums"
                        />
                      </label>
                      <label className="flex flex-col gap-1 font-medium">
                        Next Due (days)
                        <input
                          type="number"
                          value={calDueDays}
                          onChange={(e) => setCalDueDays(e.target.value)}
                          disabled={!isAdmin || calSaving}
                          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-sm tabular-nums"
                        />
                      </label>
                    </div>
                    <label className="flex flex-col gap-1 text-xs font-medium">
                      Method
                      <input
                        type="text"
                        value={calMethod}
                        onChange={(e) => setCalMethod(e.target.value)}
                        disabled={!isAdmin || calSaving}
                        className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-sm"
                      />
                    </label>
                    <div>
                      <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        loading={calSaving}
                        disabled={!isAdmin || calSaving}
                      >
                        Log Calibration
                      </Button>
                    </div>
                  </form>
                </Card>
              </div>
            ),
          },
        ]}
      />
    </div>
  );
};
