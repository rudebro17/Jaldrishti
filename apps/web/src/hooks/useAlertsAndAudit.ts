import { useEffect, useState } from 'react';
import type { Firestore } from 'firebase/firestore';
import {
  subscribeActionAudit,
  subscribeAlerts,
  type AlertRecord,
  type AuditRecord,
} from '../lib/firebase/firestore.js';

export interface UseAlertsAndAuditResult {
  alerts: AlertRecord[];
  audit: AuditRecord[];
  unreadCount: number;
  loading: boolean;
  error: Error | null;
}

export function useAlertsAndAudit(
  firestore: Firestore | null,
  nodeId: string,
): UseAlertsAndAuditResult {
  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [audit, setAudit] = useState<AuditRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(firestore));
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    setAlerts([]);
    setAudit([]);
    setError(null);

    if (!firestore) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubAlerts = subscribeAlerts(
      firestore,
      nodeId,
      (data) => {
        setLoading(false);
        setError(null);
        setAlerts(data);
      },
      (err) => {
        setLoading(false);
        setError(err);
      },
    );

    const unsubAudit = subscribeActionAudit(
      firestore,
      nodeId,
      (data) => setAudit(data),
      () => {
        // Surface alert errors primarily; audit list stays empty on error
      },
    );

    return () => {
      unsubAlerts();
      unsubAudit();
    };
  }, [firestore, nodeId]);

  const unreadCount = alerts.filter((a) => !a.acknowledged).length;

  return { alerts, audit, unreadCount, loading, error };
}
