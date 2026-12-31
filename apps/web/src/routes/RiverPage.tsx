import React from 'react';
import { Card } from '../components/kit/Card.js';
import { ProvenanceBadge } from '../components/kit/ProvenanceBadge.js';
import { Stat } from '../components/kit/Stat.js';
import { StatusChip } from '../components/kit/StatusChip.js';

interface RiverStation {
  name: string;
  ph: number;
  do_mg_l: number;
  temp_c: number;
  conductivity_us_cm: number;
  turbidity_ntu: number;
}

const UPSTREAM_STATION: RiverStation = {
  name: 'Upstream Reference Station',
  ph: 7.4,
  do_mg_l: 7.1,
  temp_c: 26.2,
  conductivity_us_cm: 310,
  turbidity_ntu: 4.5,
};

const DOWNSTREAM_STATION: RiverStation = {
  name: 'Downstream Preview Station',
  ph: 7.9,
  do_mg_l: 5.3,
  temp_c: 27.1,
  conductivity_us_cm: 540,
  turbidity_ntu: 18.2,
};

export const RiverPage: React.FC = () => {
  const deltaDo = DOWNSTREAM_STATION.do_mg_l - UPSTREAM_STATION.do_mg_l;
  const deltaCond = DOWNSTREAM_STATION.conductivity_us_cm - UPSTREAM_STATION.conductivity_us_cm;
  const deltaTurb = DOWNSTREAM_STATION.turbidity_ntu - UPSTREAM_STATION.turbidity_ntu;
  const deltaPh = DOWNSTREAM_STATION.ph - UPSTREAM_STATION.ph;
  const deltaTemp = DOWNSTREAM_STATION.temp_c - UPSTREAM_STATION.temp_c;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-xl font-bold text-[var(--text-primary)]">
            River Mode Preview (river_demo)
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Uses the same `devices/{'{nodeId}'}` schema with `mode: &quot;river&quot;`. No feed
            logger or relay controls apply in river mode.
          </p>
        </div>
        <ProvenanceBadge kind="SIMULATED" />
      </div>

      {/* Permanent Concept Preview Banner */}
      <div
        role="status"
        className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--status-caution-border)] bg-[var(--status-caution-bg)] px-4 py-2.5 text-xs font-medium text-[var(--status-caution-fg)]"
      >
        <StatusChip tone="caution" label="Concept preview, simulated data" />
        <span>
          All values on this page are simulated preview data for architectural demonstration only.
        </span>
      </div>

      {/* Schematic River Diagram (No Map API Key) */}
      <Card
        title="Schematic River Reach"
        subtitle="Upstream vs. downstream comparison without external map dependencies."
        actions={<ProvenanceBadge kind="SIMULATED" />}
      >
        <svg
          viewBox="0 0 600 120"
          className="h-28 w-full"
          role="img"
          aria-label="Schematic river diagram showing upstream and downstream simulated nodes"
        >
          <path
            d="M 20 60 Q 160 35, 300 60 T 580 60"
            fill="none"
            stroke="var(--brand-primary)"
            strokeWidth="12"
            strokeLinecap="round"
            opacity="0.25"
          />
          <line x1="20" y1="60" x2="580" y2="60" stroke="var(--brand-primary)" strokeWidth="2" strokeDasharray="6 4" />
          <circle cx="140" cy="54" r="9" fill="var(--brand-primary)" />
          <text x="140" y="34" textAnchor="middle" fontSize="11" fill="currentColor">
            Upstream (Simulated)
          </text>
          <circle cx="460" cy="66" r="9" fill="var(--status-caution-fg)" />
          <text x="460" y="96" textAnchor="middle" fontSize="11" fill="currentColor">
            Downstream (Simulated)
          </text>
        </svg>
      </Card>

      {/* Upstream vs Downstream + Delta */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {[UPSTREAM_STATION, DOWNSTREAM_STATION].map((st) => (
          <Card key={st.name} title={st.name} actions={<ProvenanceBadge kind="SIMULATED" />}>
            <div className="grid grid-cols-2 gap-3">
              <Stat label="pH" value={st.ph.toFixed(2)} />
              <Stat label="DO" value={st.do_mg_l.toFixed(1)} unit="mg/L" />
              <Stat label="Temp" value={st.temp_c.toFixed(1)} unit="°C" />
              <Stat label="Conductivity" value={String(st.conductivity_us_cm)} unit="µS/cm" />
              <Stat label="Turbidity" value={st.turbidity_ntu.toFixed(1)} unit="NTU" />
            </div>
          </Card>
        ))}

        <Card title="Station Delta (Downstream − Upstream)" actions={<ProvenanceBadge kind="SIMULATED" />}>
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Δ pH" value={`${deltaPh >= 0 ? '+' : ''}${deltaPh.toFixed(2)}`} />
            <Stat label="Δ DO" value={`${deltaDo >= 0 ? '+' : ''}${deltaDo.toFixed(1)}`} unit="mg/L" />
            <Stat label="Δ Temp" value={`${deltaTemp >= 0 ? '+' : ''}${deltaTemp.toFixed(1)}`} unit="°C" />
            <Stat
              label="Δ Conductivity"
              value={`${deltaCond >= 0 ? '+' : ''}${deltaCond}`}
              unit="µS/cm"
            />
            <Stat
              label="Δ Turbidity"
              value={`${deltaTurb >= 0 ? '+' : ''}${deltaTurb.toFixed(1)}`}
              unit="NTU"
            />
          </div>
        </Card>
      </div>

      {/* Future Work Architecture Note */}
      <Card title="Future Work: Solar GSM / LoRa River Nodes">
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          Planned river-stretch deployments replace mains power and Wi-Fi with solar-charged LiFePO4
          battery packs and GSM/LoRaWAN telemetry uplinks writing to the same{' '}
          <code>devices/{'{nodeId}'}/live_sensors</code> path with <code>mode: &quot;river&quot;</code>.
          Feed logging and relay actuation remain disabled for river nodes.
        </p>
      </Card>
    </div>
  );
};
