import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { SpeciesProfile } from '@jaldrishti/core';
import speciesData from '../../../shared/species.json';
import { AppShell, type NodeOption } from './components/shell/AppShell.js';
import { DashboardPage } from './routes/DashboardPage.js';
import { UnbuiltRoutePage } from './routes/UnbuiltRoutePage.js';
import { KitPage } from './routes/KitPage.js';
import { LoginPage } from './routes/LoginPage.js';

const NODES: ReadonlyArray<NodeOption> = [
  { id: 'tank_1', label: 'Tank 1 (Live)' },
  { id: 'sim_tank', label: 'Simulator Tank' },
  { id: 'river_demo', label: 'River Demo' },
];

const SPECIES_LIST = speciesData as ReadonlyArray<SpeciesProfile>;

export const AppRoutes: React.FC = () => {
  const [nodeId, setNodeId] = useState<string>('tank_1');
  const [speciesId, setSpeciesId] = useState<string>(SPECIES_LIST[0]?.id ?? 'tilapia');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [soundMuted, setSoundMuted] = useState<boolean>(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const activeSpecies = SPECIES_LIST.find((s) => s.id === speciesId) ?? SPECIES_LIST[0] ?? null;

  return (
    <AppShell
      nodes={NODES}
      selectedNodeId={nodeId}
      onSelectNode={setNodeId}
      speciesList={SPECIES_LIST}
      selectedSpeciesId={speciesId}
      onSelectSpecies={setSpeciesId}
      theme={theme}
      onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
      soundMuted={soundMuted}
      onToggleSound={() => setSoundMuted((prev) => !prev)}
      unreadAlerts={0}
    >
      <Routes>
        <Route path="/" element={<DashboardPage nodeId={nodeId} species={activeSpecies} />} />
        <Route
          path="/control"
          element={
            <UnbuiltRoutePage
              title="Relays & Control"
              description="Not built yet. Four-channel relay controls, AUTO/MANUAL override, and cooldown timers will be wired here in a later stage."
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
            <UnbuiltRoutePage
              title="Feed Logger"
              description="Not built yet. Feed entry form, live TAN preview, and feed history will be wired here in a later stage."
            />
          }
        />
        <Route
          path="/validation"
          element={
            <UnbuiltRoutePage
              title="Pilot Validation & Calibration"
              description="Not built yet. Drop-kit TAN validation and probe calibration logs will be wired here in a later stage."
            />
          }
        />
        <Route
          path="/alerts"
          element={
            <UnbuiltRoutePage
              title="Alerts & Action Audit"
              description="Not built yet. Alert feed, acknowledgement, and relay audit trail will be wired here in a later stage."
            />
          }
        />
        <Route
          path="/assistant"
          element={
            <UnbuiltRoutePage
              title="JalDrishti Sahayak"
              description="Not built yet. Tank-specific AI assistant (English, Hindi, Hinglish) will be wired here in a later stage."
            />
          }
        />
        <Route
          path="/river"
          element={
            <UnbuiltRoutePage
              title="River Mode Preview"
              description="Not built yet. Upstream/downstream river monitoring stations will be wired here in a later stage."
            />
          }
        />
        {import.meta.env.DEV && <Route path="/_kit" element={<KitPage />} />}
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
};

export const App: React.FC = () => (
  <BrowserRouter>
    <AppRoutes />
  </BrowserRouter>
);

export default App;
