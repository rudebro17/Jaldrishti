import { useEffect, useState } from 'react';
import type { Database } from 'firebase/database';
import {
  isValidDoMgL,
  isValidPh,
  isValidTdsPpm,
  isValidTempC,
  type SensorFrame,
} from '@jaldrishti/core';
import { subscribeSensorFrame } from '../lib/firebase/rtdb.js';

export const SPARKLINE_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

export interface SensorHistoryPoint {
  t_ms: number;
  temp_c: number | null;
  do_mg_l: number | null;
  ph: number | null;
  tds_ppm: number | null;
}

export type TrendDirection = 'up' | 'down' | 'flat';

export interface UseSensorsResult {
  sensors: SensorFrame | null;
  history: ReadonlyArray<SensorHistoryPoint>;
  loading: boolean;
  error: Error | null;
}

export function computeTrend(
  values: ReadonlyArray<number | null>,
  epsilon = 0.05,
): TrendDirection {
  const valid = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (valid.length < 2) return 'flat';
  const first = valid[0]!;
  const last = valid[valid.length - 1]!;
  const diff = last - first;
  if (diff > epsilon) return 'up';
  if (diff < -epsilon) return 'down';
  return 'flat';
}

export function useSensors(db: Database | null, nodeId: string): UseSensorsResult {
  const [sensors, setSensors] = useState<SensorFrame | null>(null);
  const [history, setHistory] = useState<SensorHistoryPoint[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(db));
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    setSensors(null);
    setHistory([]);
    setError(null);

    if (!db) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsub = subscribeSensorFrame(
      db,
      nodeId,
      (frame) => {
        setLoading(false);
        setError(null);
        setSensors(frame);

        if (!frame) return;

        const point: SensorHistoryPoint = {
          t_ms: frame.updated_at_ms,
          temp_c: isValidTempC(frame.temp_smoothed ?? frame.temp_c)
            ? (frame.temp_smoothed ?? frame.temp_c)
            : null,
          do_mg_l: isValidDoMgL(frame.do_smoothed ?? frame.do_mg_l)
            ? (frame.do_smoothed ?? frame.do_mg_l)
            : null,
          ph: isValidPh(frame.ph_smoothed ?? frame.ph) ? (frame.ph_smoothed ?? frame.ph) : null,
          tds_ppm: isValidTdsPpm(frame.tds_ppm) ? frame.tds_ppm : null,
        };

        setHistory((prev) => {
          const cutoff = frame.updated_at_ms - SPARKLINE_WINDOW_MS;
          const filtered = prev.filter((p) => p.t_ms >= cutoff && p.t_ms !== point.t_ms);
          return [...filtered, point];
        });
      },
      (err) => {
        setLoading(false);
        setError(err);
      },
    );

    return () => {
      unsub();
    };
  }, [db, nodeId]);

  return { sensors, history, loading, error };
}
