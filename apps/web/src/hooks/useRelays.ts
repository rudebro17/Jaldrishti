import { useEffect, useState } from 'react';
import type { Database } from 'firebase/database';
import type { Control, MlLatest, RelayState } from '@jaldrishti/core';
import {
  subscribeControl,
  subscribeMlLatest,
  subscribeRelayState,
} from '../lib/firebase/rtdb.js';

export type CommandAckStatus = 'idle' | 'pending' | 'acked' | 'no_response';

export function deriveCommandAckStatus(
  pendingCommandId: string | null,
  sentAtMs: number | null,
  ackCommandId: string | null | undefined,
  nowMs: number,
): CommandAckStatus {
  if (!pendingCommandId) return 'idle';
  if (ackCommandId === pendingCommandId) return 'acked';
  if (sentAtMs !== null && nowMs - sentAtMs >= 10_000) return 'no_response';
  return 'pending';
}

export interface UseRelaysResult {
  relayState: RelayState | null;
  control: Control | null;
  ml: MlLatest | null;
  loading: boolean;
  error: Error | null;
}

export function useRelays(db: Database | null, nodeId: string): UseRelaysResult {
  const [relayState, setRelayState] = useState<RelayState | null>(null);
  const [control, setControl] = useState<Control | null>(null);
  const [ml, setMl] = useState<MlLatest | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(db));
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    setRelayState(null);
    setControl(null);
    setMl(null);
    setError(null);

    if (!db) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubRelay = subscribeRelayState(
      db,
      nodeId,
      (data) => {
        setLoading(false);
        setError(null);
        setRelayState(data);
      },
      (err) => {
        setLoading(false);
        setError(err);
      },
    );

    const unsubControl = subscribeControl(
      db,
      nodeId,
      (data) => setControl(data),
      () => {},
    );

    const unsubMl = subscribeMlLatest(
      db,
      nodeId,
      (data) => setMl(data),
      () => {},
    );

    return () => {
      unsubRelay();
      unsubControl();
      unsubMl();
    };
  }, [db, nodeId]);

  return { relayState, control, ml, loading, error };
}
