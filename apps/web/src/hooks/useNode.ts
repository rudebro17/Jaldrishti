import { useCallback, useEffect, useState } from 'react';
import { onValue, ref, type Database } from 'firebase/database';
import type { ActiveConfig, SpeciesProfile } from '@jaldrishti/core';
import { subscribeActiveConfig } from '../lib/firebase/rtdb.js';

export type NodeId = 'tank_1' | 'sim_tank' | 'river_demo';

export interface NodeMeta {
  name: string;
  mode: 'tank' | 'river';
  location?: string;
  tank_volume_l: number;
  active_species: string;
  tds_baseline_ppm?: number;
  data_source?: 'real' | 'simulated';
}

export type SpeciesSyncState = 'idle' | 'waiting' | 'synced';

export function deriveSpeciesSyncState(
  pendingVersion: number | null,
  deviceConfigVersion: number | null | undefined,
): SpeciesSyncState {
  if (pendingVersion === null) return 'idle';
  if (
    typeof deviceConfigVersion === 'number' &&
    deviceConfigVersion >= pendingVersion
  ) {
    return 'synced';
  }
  return 'waiting';
}

export interface UseNodeResult {
  nodeId: NodeId;
  setNodeId: (id: NodeId) => void;
  speciesId: string;
  setSpeciesId: (id: string) => void;
  activeSpecies: SpeciesProfile | null;
  meta: NodeMeta | null;
  activeConfig: ActiveConfig | null;
}

export function useNode(
  db: Database | null,
  speciesList: ReadonlyArray<SpeciesProfile>,
  initialNodeId: NodeId = 'tank_1',
): UseNodeResult {
  const [nodeId, setNodeIdState] = useState<NodeId>(initialNodeId);
  const [speciesId, setSpeciesId] = useState<string>(speciesList[0]?.id ?? 'tilapia');
  const [meta, setMeta] = useState<NodeMeta | null>(null);
  const [activeConfig, setActiveConfig] = useState<ActiveConfig | null>(null);

  const setNodeId = useCallback((id: NodeId) => {
    setNodeIdState(id);
  }, []);

  useEffect(() => {
    setMeta(null);
    setActiveConfig(null);
    if (!db) return;

    const unsubMeta = onValue(
      ref(db, `devices/${nodeId}/meta`),
      (snapshot) => {
        const val = snapshot.val() as NodeMeta | null;
        setMeta(val);
        if (val?.active_species) {
          setSpeciesId(val.active_species);
        }
      },
      () => {
        setMeta(null);
      },
    );

    const unsubConfig = subscribeActiveConfig(
      db,
      nodeId,
      (cfg) => {
        setActiveConfig(cfg);
        if (cfg?.species_id) {
          setSpeciesId(cfg.species_id);
        }
      },
      () => {
        setActiveConfig(null);
      },
    );

    return () => {
      unsubMeta();
      unsubConfig();
    };
  }, [db, nodeId]);

  const activeSpecies =
    speciesList.find((s) => s.id === speciesId) ?? speciesList[0] ?? null;

  return {
    nodeId,
    setNodeId,
    speciesId,
    setSpeciesId,
    activeSpecies,
    meta,
    activeConfig,
  };
}
