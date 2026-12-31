import React, { useEffect, useMemo, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { SpeciesProfile } from '@jaldrishti/core';
import speciesData from '../../../shared/species.json';
import { AppShell, type NodeOption } from './components/shell/AppShell.js';
import {
  SpeciesAdminDrawer,
  SpeciesConfirmDialog,
} from './components/dashboard/index.js';
import { DashboardPage } from './routes/DashboardPage.js';
import { ControlPage } from './routes/ControlPage.js';
import { FeedPage } from './routes/FeedPage.js';
import { AlertsPage } from './routes/AlertsPage.js';
import { ValidationPage } from './routes/ValidationPage.js';
import { RiverPage } from './routes/RiverPage.js';
import { AssistantPage } from './routes/AssistantPage.js';
import { UnbuiltRoutePage } from './routes/UnbuiltRoutePage.js';
import { Toast } from './components/kit/Toast.js';
import { playAlertSiren, showBrowserNotification } from './lib/sound.js';
import { KitPage } from './routes/KitPage.js';
import { LoginPage } from './routes/LoginPage.js';
import {
  deriveSpeciesSyncState,
  useAlertsAndAudit,
  useDeviceStatus,
  useFeedLogs,
  useNode,
  useRelays,
  useSensors,
  useValidationAndCalibration,
  type NodeId,
} from './hooks/index.js';
import {
  getFirebaseServices,
  subscribeAuthSession,
  subscribeSpeciesProfiles,
  switchNodeSpecies,
  type AuthSession,
} from './lib/firebase/index.js';

const NODES: ReadonlyArray<NodeOption> = [
  { id: 'tank_1', label: 'Tank 1 (Live)' },
  { id: 'sim_tank', label: 'Simulator Tank' },
  { id: 'river_demo', label: 'River Demo' },
];

const SEEDED_SPECIES = speciesData as ReadonlyArray<SpeciesProfile>;

export const AppRoutes: React.FC = () => {
  const services = useMemo(() => getFirebaseServices(), []);
  const db = services?.db ?? null;
  const firestore = services?.firestore ?? null;
  const auth = services?.auth ?? null;

  const [session, setSession] = useState<AuthSession | null>(null);
  const [speciesList, setSpeciesList] = useState<ReadonlyArray<SpeciesProfile>>(SEEDED_SPECIES);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [soundMuted, setSoundMuted] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);
  const [dismissedToastId, setDismissedToastId] = useState<string | null>(null);

  const [pendingTargetSpecies, setPendingTargetSpecies] = useState<SpeciesProfile | null>(null);
  const [savingSpecies, setSavingSpecies] = useState(false);
  const [speciesError, setSpeciesError] = useState<string | null>(null);
  const [pendingVersion, setPendingVersion] = useState<number | null>(null);
  const [adminDrawerOpen, setAdminDrawerOpen] = useState(false);

  const defaultNode = (import.meta.env.VITE_DEFAULT_NODE_ID as NodeId | undefined) ?? 'tank_1';
  const { nodeId, setNodeId, speciesId, setSpeciesId, activeSpecies, meta, activeConfig } =
    useNode(db, speciesList, defaultNode);
  const { sensors, history, loading, error } = useSensors(db, nodeId);
  const { status, health, nowMs } = useDeviceStatus(db, nodeId);
  const {
    relayState,
    control,
    ml,
    loading: relaysLoading,
    error: relaysError,
  } = useRelays(db, nodeId);
  const { logs: feedLogs, loading: feedLoading, error: feedError } = useFeedLogs(
    firestore,
    nodeId,
  );
  const {
    alerts,
    audit,
    unreadCount,
    loading: alertsLoading,
    error: alertsError,
  } = useAlertsAndAudit(firestore, nodeId);
  const {
    validations,
    calibrations,
    loading: valLoading,
    error: valError,
  } = useValidationAndCalibration(firestore, nodeId);

  const nodeMode: 'tank' | 'river' =
    meta?.mode ?? (nodeId === 'river_demo' ? 'river' : 'tank');

  const latestUnreadAlert = alerts.find((a) => !a.acknowledged && a.id !== dismissedToastId) ?? null;

  useEffect(() => {
    if (!latestUnreadAlert) return;
    if (latestUnreadAlert.severity === 'danger' || latestUnreadAlert.severity === 'critical') {
      if (soundEnabled && !soundMuted) {
        playAlertSiren(false);
      }
      showBrowserNotification(`JalDrishti (${nodeId})`, latestUnreadAlert.message);
    }
  }, [latestUnreadAlert, nodeId, soundEnabled, soundMuted]);

  const syncState = deriveSpeciesSyncState(pendingVersion, status?.config_version);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (!auth) return;
    const unsub = subscribeAuthSession(auth, setSession);
    return () => unsub();
  }, [auth]);

  useEffect(() => {
    if (!firestore) return;
    const unsub = subscribeSpeciesProfiles(
      firestore,
      (profiles) => {
        if (profiles.length > 0) setSpeciesList(profiles);
      },
      () => {
        // Keep seeded fallback when offline or unauthenticated
      },
    );
    return () => unsub();
  }, [firestore]);

  const handleSelectSpecies = (nextId: string) => {
    const target = speciesList.find((s) => s.id === nextId);
    if (!target) return;

    const canWrite = session?.role === 'operator' || session?.role === 'admin';
    if (db && canWrite) {
      setSpeciesError(null);
      setPendingTargetSpecies(target);
      return;
    }

    // Local preview only when viewer/signed out
    setSpeciesId(nextId);
  };

  const handleConfirmSpeciesSwitch = async () => {
    if (!db || !pendingTargetSpecies) return;
    setSavingSpecies(true);
    setSpeciesError(null);
    try {
      const updated = await switchNodeSpecies(db, nodeId, pendingTargetSpecies, activeConfig);
      setSpeciesId(pendingTargetSpecies.id);
      setPendingVersion(updated.version);
      setPendingTargetSpecies(null);
    } catch (err) {
      setSpeciesError(err instanceof Error ? err.message : 'Failed to sync species.');
    } finally {
      setSavingSpecies(false);
    }
  };

  return (
    <AppShell
      nodes={NODES}
      selectedNodeId={nodeId}
      onSelectNode={(id) => {
        setPendingVersion(null);
        setNodeId(id as NodeId);
      }}
      speciesList={speciesList}
      selectedSpeciesId={speciesId}
      onSelectSpecies={handleSelectSpecies}
      deviceStatus={status}
      health={health}
      nowMs={nowMs}
      nodeMode={nodeMode}
      userRole={session?.role ?? null}
      isSignedIn={Boolean(session)}
      theme={theme}
      onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
      soundMuted={soundMuted}
      onToggleSound={() => setSoundMuted((prev) => !prev)}
      unreadAlerts={unreadCount}
    >
      {latestUnreadAlert && (
        <div className="mb-4">
          <Toast
            tone={latestUnreadAlert.severity === 'caution' ? 'caution' : 'critical'}
            title={`${latestUnreadAlert.parameter} (${latestUnreadAlert.severity})`}
            message={latestUnreadAlert.message}
            onDismiss={() => setDismissedToastId(latestUnreadAlert.id)}
          />
        </div>
      )}
      <Routes>
        <Route
          path="/"
          element={
            <DashboardPage
              nodeId={nodeId}
              species={activeSpecies}
              sensors={sensors}
              history={history}
              loading={loading}
              error={error}
              health={health}
              nowMs={nowMs}
              tdsBaselinePpm={meta?.tds_baseline_ppm ?? 320}
              db={db}
              ml={ml}
              relayState={relayState}
              userRole={session?.role ?? null}
              userEmail={session?.user.email ?? null}
              syncState={syncState}
              onOpenAdminSpecies={() => setAdminDrawerOpen(true)}
            />
          }
        />
        <Route
          path="/control"
          element={
            <ControlPage
              nodeId={nodeId}
              db={db}
              userRole={session?.role ?? null}
              relayState={relayState}
              control={control}
              config={activeConfig}
              sensors={sensors}
              ml={ml}
              loading={relaysLoading}
              error={relaysError}
              nowMs={nowMs}
            />
          }
        />
        <Route
          path="/history"
          element={
            <UnbuiltRoutePage
              title="Telemetry History"
              description="Not built yet. Time-series charts with species ideal bands and event markers will be wired here in a later stage."
            />
          }
        />
        <Route
          path="/feed"
          element={
            <FeedPage
              nodeId={nodeId}
              firestore={firestore}
              rtdb={db}
              userRole={session?.role ?? null}
              userEmail={session?.user.email ?? null}
              defaultVolumeL={meta?.tank_volume_l ?? 500}
              species={activeSpecies ?? SEEDED_SPECIES[0]!}
              sensors={sensors}
              logs={feedLogs}
              logsLoading={feedLoading}
              logsError={feedError}
              control={control}
              relayState={relayState}
              isDeviceOffline={health.isOffline}
              nowMs={nowMs}
            />
          }
        />
        <Route
          path="/validation"
          element={
            <ValidationPage
              nodeId={nodeId}
              firestore={firestore}
              userRole={session?.role ?? null}
              userEmail={session?.user.email ?? null}
              sensors={sensors}
              ml={ml}
              feedLogs={feedLogs}
              validations={validations}
              calibrations={calibrations}
              loading={valLoading}
              error={valError}
              isDeviceOffline={health.isOffline}
              nowMs={nowMs}
            />
          }
        />
        <Route
          path="/alerts"
          element={
            <AlertsPage
              nodeId={nodeId}
              firestore={firestore}
              userRole={session?.role ?? null}
              alerts={alerts}
              audit={audit}
              loading={alertsLoading}
              error={alertsError}
              soundEnabled={soundEnabled}
              soundMuted={soundMuted}
              onEnableSound={() => setSoundEnabled(true)}
              onToggleMute={() => setSoundMuted((p) => !p)}
            />
          }
        />
        <Route
          path="/assistant"
          element={
            <AssistantPage
              nodeId={nodeId}
              apiBaseUrl={
                (import.meta.env.VITE_ML_API_BASE_URL as string | undefined) ??
                'http://localhost:8000/api/v1'
              }
              getIdToken={session ? () => session.user.getIdToken() : null}
            />
          }
        />
        <Route path="/river" element={<RiverPage />} />
        {import.meta.env.DEV && <Route path="/_kit" element={<KitPage />} />}
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      <SpeciesConfirmDialog
        open={Boolean(pendingTargetSpecies)}
        targetSpecies={pendingTargetSpecies}
        saving={savingSpecies}
        error={speciesError}
        onCancel={() => setPendingTargetSpecies(null)}
        onConfirm={handleConfirmSpeciesSwitch}
      />

      <SpeciesAdminDrawer
        open={adminDrawerOpen}
        onClose={() => setAdminDrawerOpen(false)}
        firestore={firestore}
        onSaved={(profile) => {
          setSpeciesList((prev) => {
            const exists = prev.some((p) => p.id === profile.id);
            return exists ? prev.map((p) => (p.id === profile.id ? profile : p)) : [...prev, profile];
          });
        }}
      />
    </AppShell>
  );
};

export const App: React.FC = () => (
  <BrowserRouter>
    <AppRoutes />
  </BrowserRouter>
);

export default App;
