import { useEffect, useState } from 'react';
import type { Firestore } from 'firebase/firestore';
import {
  subscribeCalibrations,
  subscribePilotValidations,
} from '../lib/firebase/firestore.js';
import type { CalibrationEntry, ValidationEntry } from '../lib/validation.js';

export function useValidationAndCalibration(firestore: Firestore | null, nodeId: string) {
  const [validations, setValidations] = useState<ValidationEntry[]>([]);
  const [calibrations, setCalibrations] = useState<CalibrationEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(firestore));
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    setValidations([]);
    setCalibrations([]);
    setError(null);

    if (!firestore) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubVal = subscribePilotValidations(
      firestore,
      nodeId,
      (data) => {
        setLoading(false);
        setError(null);
        setValidations(data);
      },
      (err) => {
        setLoading(false);
        setError(err);
      },
    );

    const unsubCal = subscribeCalibrations(
      firestore,
      nodeId,
      (data) => setCalibrations(data),
      () => {},
    );

    return () => {
      unsubVal();
      unsubCal();
    };
  }, [firestore, nodeId]);

  return { validations, calibrations, loading, error };
}
