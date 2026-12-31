import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bell,
  Bot,
  ClipboardCheck,
  Droplets,
  History,
  LayoutDashboard,
  Moon,
  Sliders,
  Sun,
  Utensils,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import type { DeviceStatus, SpeciesProfile, UserRole } from '@jaldrishti/core';
import { BrandLogo, StatusChip, type StatusTone } from '../kit/index.js';
import type { DeviceHealthSummary } from '../../hooks/useDeviceStatus.js';

export interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  Icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}

export const PRIMARY_NAV: ReadonlyArray<NavItem> = [
  { to: '/', label: 'Overview', shortLabel: 'Home', Icon: LayoutDashboard },
  { to: '/control', label: 'Relays & Control', shortLabel: 'Control', Icon: Sliders },
  { to: '/history', label: 'History', shortLabel: 'History', Icon: History },
  { to: '/feed', label: 'Feed Log', shortLabel: 'Feed', Icon: Utensils },
  { to: '/validation', label: 'Validation', shortLabel: 'Valid', Icon: ClipboardCheck },
  { to: '/alerts', label: 'Alerts', shortLabel: 'Alerts', Icon: Bell },
  { to: '/assistant', label: 'Sahayak AI', shortLabel: 'AI', Icon: Bot },
  { to: '/river', label: 'River Mode', shortLabel: 'River', Icon: Waves },
];

export const MOBILE_NAV = PRIMARY_NAV.slice(0, 5);

export interface NodeOption {
  id: 'tank_1' | 'sim_tank' | 'river_demo';
  label: string;
}

export interface AppShellProps {
  children: React.ReactNode;
  nodes: ReadonlyArray<NodeOption>;
  selectedNodeId: string;
  onSelectNode: (id: string) => void;
  speciesList: ReadonlyArray<SpeciesProfile>;
  selectedSpeciesId: string;
  onSelectSpecies: (id: string) => void;
  deviceStatus?: DeviceStatus | null;
  health?: DeviceHealthSummary;
  nowMs?: number;
  nodeMode?: 'tank' | 'river';
  userRole?: UserRole | null;
  isSignedIn?: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  soundMuted: boolean;
  onToggleSound: () => void;
  unreadAlerts?: number;
}

function deriveHealthChip(
  status: DeviceStatus | null | undefined,
  nowMs: number | undefined,
): { tone: StatusTone; label: string } {
  if (!status || nowMs === undefined) {
    return { tone: 'offline', label: 'No telemetry' };
  }
  const ageS = Math.max(0, Math.floor((nowMs - status.last_heartbeat_ms) / 1000));
  if (ageS < 30) {
    return { tone: 'optimal', label: `Online · ${ageS}s` };
  }
  if (ageS <= 60) {
    return { tone: 'caution', label: `Delayed · ${ageS}s` };
  }
  return { tone: 'offline', label: 'Offline: local failsafe expected' };
}

export const AppShell: React.FC<AppShellProps> = ({
  children,
  nodes,
  selectedNodeId,
  onSelectNode,
  speciesList,
  selectedSpeciesId,
  onSelectSpecies,
  deviceStatus = null,
  health: healthProp,
  nowMs,
  nodeMode = 'tank',
  userRole = null,
  isSignedIn = false,
  theme,
  onToggleTheme,
  soundMuted,
  onToggleSound,
  unreadAlerts = 0,
}) => {
  const navigate = useNavigate();
  const health = healthProp ?? deriveHealthChip(deviceStatus, nowMs);

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
          <div className="flex items-center gap-3">
            <NavLink to="/" className="rounded focus-visible:outline-2">
              <BrandLogo />
            </NavLink>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Node Selector Slot */}
            <label className="sr-only" htmlFor="node-selector">
              Select node
            </label>
            <div className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2 py-1">
              <Droplets className="h-3.5 w-3.5 text-[var(--brand-primary)]" aria-hidden={true} />
              <select
                id="node-selector"
                value={selectedNodeId}
                onChange={(e) => onSelectNode(e.target.value)}
                className="bg-transparent text-xs font-medium text-[var(--text-primary)] focus:outline-none cursor-pointer"
              >
                {nodes.map((n) => (
                  <option key={n.id} value={n.id} className="bg-[var(--bg-surface)]">
                    {n.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Species Selector Slot */}
            <label className="sr-only" htmlFor="species-selector">
              Select species
            </label>
            <div className="hidden sm:inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2 py-1">
              <Activity className="h-3.5 w-3.5 text-[var(--brand-primary)]" aria-hidden={true} />
              <select
                id="species-selector"
                value={selectedSpeciesId}
                onChange={(e) => onSelectSpecies(e.target.value)}
                className="max-w-[160px] truncate bg-transparent text-xs font-medium text-[var(--text-primary)] focus:outline-none cursor-pointer"
              >
                {speciesList.map((s) => (
                  <option key={s.id} value={s.id} className="bg-[var(--bg-surface)]">
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Device Health Slot */}
            <StatusChip tone={health.tone} label={health.label} />

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
              className="ui-transition inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
            >
              {theme === 'light' ? (
                <Moon className="h-4 w-4" aria-hidden={true} />
              ) : (
                <Sun className="h-4 w-4" aria-hidden={true} />
              )}
            </button>

            {/* Sound Toggle */}
            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundMuted ? 'Unmute alert sounds' : 'Mute alert sounds'}
              aria-pressed={!soundMuted}
              className="ui-transition inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
            >
              {soundMuted ? (
                <VolumeX className="h-4 w-4" aria-hidden={true} />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden={true} />
              )}
            </button>

            {/* Alerts Bell */}
            <button
              type="button"
              onClick={() => navigate('/alerts')}
              aria-label={`Open alerts (${unreadAlerts} unread)`}
              className="ui-transition relative inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] cursor-pointer"
            >
              <Bell className="h-4 w-4" aria-hidden={true} />
              {unreadAlerts > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--status-critical-fg)] px-1 text-[10px] font-bold text-white tabular-nums">
                  {unreadAlerts}
                </span>
              )}
            </button>

            <NavLink
              to="/login"
              className="ui-transition inline-flex h-8 items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
            >
              {isSignedIn ? (userRole ?? 'signed in') : 'Sign in'}
            </NavLink>
          </div>
        </div>
      </header>

      {/* Body: Side Nav (desktop) + Main Content */}
      <div className="mx-auto flex w-full max-w-7xl flex-1">
        <aside
          aria-label="Primary navigation"
          className="hidden md:flex w-56 shrink-0 flex-col gap-1 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
        >
          {PRIMARY_NAV.filter((item) =>
            nodeMode === 'river' ? item.to !== '/control' && item.to !== '/feed' : true,
          ).map(({ to, label, Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `ui-transition flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium ${
                  isActive
                    ? 'bg-[var(--brand-subtle)] text-[var(--brand-subtle-fg)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden={true} />
              <span>{label}</span>
            </NavLink>
          ))}
          {import.meta.env.DEV && (
            <NavLink
              to="/_kit"
              className={({ isActive }) =>
                `ui-transition mt-4 flex items-center gap-2.5 rounded-md border border-dashed border-[var(--border-strong)] px-3 py-2 text-xs font-medium ${
                  isActive
                    ? 'bg-[var(--brand-subtle)] text-[var(--brand-subtle-fg)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]'
                }`
              }
            >
              <span>Component Kit (/_kit)</span>
            </NavLink>
          )}
        </aside>

        <main className="min-w-0 flex-1 px-3 py-4 pb-20 sm:px-6 md:pb-6">{children}</main>
      </div>

      {/* Bottom Nav (mobile) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex md:hidden border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]"
      >
        {MOBILE_NAV.filter((item) =>
          nodeMode === 'river' ? item.to !== '/control' && item.to !== '/feed' : true,
        ).map(({ to, shortLabel, Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `ui-transition flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium ${
                isActive ? 'text-[var(--brand-primary)] font-semibold' : 'text-[var(--text-secondary)]'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden={true} />
            <span>{shortLabel}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
};
