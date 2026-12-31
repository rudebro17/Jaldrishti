import React, { useState } from 'react';
import {
  Button,
  Card,
  Dialog,
  Drawer,
  EmptyState,
  ErrorState,
  Gauge,
  ProvenanceBadge,
  Skeleton,
  Sparkline,
  StaleOverlay,
  Stat,
  StatusChip,
  Tabs,
  Toast,
  Toggle,
} from '../components/kit/index.js';

export const KitPage: React.FC = () => {
  const [toggleOn, setToggleOn] = useState(true);
  const [activeTab, setActiveTab] = useState('sense');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showToast, setShowToast] = useState(true);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-xl font-bold text-[var(--text-primary)]">
          JalDrishti Component Kit (Dev Only)
        </h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Every component and state rendered with design tokens.
        </p>
      </div>

      <Card title="StatusChip & ProvenanceBadge">
        <div className="flex flex-wrap gap-2">
          <StatusChip tone="optimal" />
          <StatusChip tone="caution" />
          <StatusChip tone="danger" />
          <StatusChip tone="critical" />
          <StatusChip tone="offline" />
          <StatusChip tone="unknown" />
          <ProvenanceBadge kind="LIVE" />
          <ProvenanceBadge kind="SIMULATED" />
          <ProvenanceBadge kind="ESTIMATED" />
        </div>
      </Card>

      <Card title="Button & Toggle">
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <Button variant="primary">Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
          <Button variant="primary" loading>
            Saving
          </Button>
          <Button variant="secondary" disabled>
            Disabled
          </Button>
        </div>
        <Toggle
          checked={toggleOn}
          onChange={setToggleOn}
          label="Auto aeration mode"
          description="Switches air pump automatically when DO drops below minimum."
        />
      </Card>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Gauge
          label="Dissolved Oxygen"
          value={5.4}
          unit="mg/L"
          min={0}
          max={12}
          idealMin={4.5}
          idealMax={6.0}
          tone="optimal"
          provenance="LIVE"
        />
        <Gauge
          label="Temperature"
          value={31.2}
          unit="°C"
          min={15}
          max={40}
          idealMin={25}
          idealMax={30}
          tone="caution"
          statusLabel="+1.2 °C above max"
          provenance="SIMULATED"
        />
        <Gauge
          label="pH Probe"
          value={null}
          unit="pH"
          min={4}
          max={10}
          idealMin={6.5}
          idealMax={8.5}
          tone="offline"
        />
      </div>

      <Card title="Stat & Sparkline">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Stat
            label="Estimated NH3"
            value="0.0160"
            unit="mg/L"
            hint="f_NH3 = 0.88% at 28.4 °C, pH 7.1"
            provenance="ESTIMATED"
          />
          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-[var(--text-secondary)]">1h DO Trend</span>
            <Sparkline values={[5.8, 5.6, 5.5, 5.4, 5.3, 5.4]} label="1h DO trend" />
          </div>
        </div>
      </Card>

      <Card title="Tabs, Dialog & Drawer">
        <Tabs
          activeId={activeTab}
          onChange={setActiveTab}
          items={[
            { id: 'sense', label: 'Sense', content: <p className="text-xs">Sense tab content</p> },
            {
              id: 'predict',
              label: 'Predict',
              content: <p className="text-xs">Predict tab content</p>,
            },
            { id: 'act', label: 'Act', content: <p className="text-xs">Act tab content</p> },
          ]}
        />
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="primary" size="sm" onClick={() => setDialogOpen(true)}>
            Open Dialog
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setDrawerOpen(true)}>
            Open Drawer
          </Button>
        </div>
      </Card>

      <Card title="States: Skeleton, Empty, Error, StaleOverlay & Toast">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-6 w-48" />
          <EmptyState
            title="No feed logs yet"
            description="Log a feed event to compute daily TAN contribution."
          />
          <ErrorState
            message="Failed to reach ML service."
            onRetry={() => setShowToast(true)}
          />
          <StaleOverlay isStale={true} lastUpdatedMs={1766752200000}>
            <Stat label="Cached Temp" value="28.4" unit="°C" />
          </StaleOverlay>
          {showToast && (
            <Toast
              tone="caution"
              title="Delayed telemetry"
              message="Last heartbeat 42s ago."
              onDismiss={() => setShowToast(false)}
            />
          )}
        </div>
      </Card>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Confirm Manual Override"
        description="Manual overrides expire automatically after 600 s."
        footer={
          <Button variant="primary" size="sm" onClick={() => setDialogOpen(false)}>
            Close
          </Button>
        }
      >
        <p>Dialog body content.</p>
      </Dialog>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title="Validation Drawer">
        <p>Drawer body content.</p>
      </Drawer>
    </div>
  );
};
