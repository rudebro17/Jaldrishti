import { useEffect, useState } from 'react';
import type { Database } from 'firebase/database';
import type { DeviceStatus } from '@jaldrishti/core';
import {
  subscribeDeviceStatus,
  subscribeServerTimeOffset,
} from '../lib/firebase/rtdb.js';
import type { StatusTone } from '../components/kit/StatusChip.js';

export type HealthState = 'online' | 'delayed' | 'offline' | 'unknown';

export interface DeviceHealthSummary {
  state: HealthState;
  tone: StatusTone;
  label: string;
  ageS: number | null;
  isOffline: boolean;
  lastSeenMs: number | null;
}

export interface UseDeviceStatusResult {
  status: DeviceStatus | null;
  serverOffsetMs: number;
  nowMs: number;
  health: DeviceHealthSummary;
  loading: boolean;
  error: Error | null;
}

export function evaluateDeviceHealth(
  status: DeviceStatus | null,
  serverNowMs: number,
): DeviceHealthSummary {
  if (!status) {
    return {
      state: 'unknown',
      tone: 'offline',
      label: 'No telemetry',
      ageS: null,
      isOffline: false,
      lastSeenMs: null,
    };
  }

  const ageS = Math.max(0, Math.floor((serverNowMs - status.last_heartbeat_ms) / 1000));

  if (ageS < 30) {
    return {
      state: 'online',
      tone: 'optimal',
      label: `Online · ${ageS}s`,
      ageS,
      isOffline: false,
      lastSeenMs: status.last_heartbeat_ms,
    };
  }

  if (ageS <= 60) {
    return {
      state: 'delayed',
      tone: 'caution',
      label: `Delayed · ${ageS}s`,
      ageS,
      isOffline: false,
      lastSeenMs: status.last_heartbeat_ms,
    };
  }

  return {
    state: 'offline',
    tone: 'offline',
    label: 'Offline: local failsafe expected',
    ageS,
    isOffline: true,
    lastSeenMs: status.last_heartbeat_ms,
  };
}

export function useDeviceStatus(db: Database | null, nodeId: string): UseDeviceStatusResult {
  const [status, setStatus] = useState<DeviceStatus | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);
  const [tickNowMs, setTickNowMs] = useState<number>(() => Date.now());
  const [loading, setLoading] = useState<boolean>(Boolean(db));
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    setStatus(null);
    setError(null);

    if (!db) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubStatus = subscribeDeviceStatus(
      db,
      nodeId,
      (data) => {
        setLoading(false);
        setError(null);
        setStatus(data);
      },
      (err) => {
        setLoading(false);
        setError(err);
      },
    );

    const unsubOffset = subscribeServerTimeOffset(db, (offset) => {
      setServerOffsetMs(offset);
    });

    const intervalId = window.setInterval(() => {
      setTickNowMs(Date.now());
    }, 1000);

    return () => {
      unsubStatus();
      unsubOffset();
      window.clearInterval(intervalId);
    };
  }, [db, nodeId]);

  const nowMs = tickNowMs + serverOffsetMs;
  const health = evaluateDeviceHealth(status, nowMs);

  return { status, serverOffsetMs, nowMs, health, loading, error };
}
