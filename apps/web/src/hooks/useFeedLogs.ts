import { useEffect, useState } from 'react';
import type { Firestore } from 'firebase/firestore';
import type { FeedLog } from '@jaldrishti/core';
import { subscribeFeedLogs } from '../lib/firebase/firestore.js';

export interface UseFeedLogsResult {
  logs: FeedLog[];
  loading: boolean;
  error: Error | null;
}

export function useFeedLogs(firestore: Firestore | null, nodeId: string): UseFeedLogsResult {
  const [logs, setLogs] = useState<FeedLog[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(firestore));
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    setLogs([]);
    setError(null);
    if (!firestore) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsub = subscribeFeedLogs(
      firestore,
      nodeId,
      (data) => {
        setLoading(false);
        setError(null);
        setLogs(data);
      },
      (err) => {
        setLoading(false);
        setError(err);
      },
    );

    return () => unsub();
  }, [firestore, nodeId]);

  return { logs, loading, error };
}
