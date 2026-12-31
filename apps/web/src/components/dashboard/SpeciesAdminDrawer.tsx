import React, { useState } from 'react';
import type { Firestore } from 'firebase/firestore';
import {
  SpeciesProfileSchema,
  validateSpeciesProfileBounds,
  type SpeciesProfile,
} from '@jaldrishti/core';
import { Button } from '../kit/Button.js';
import { Drawer } from '../kit/Drawer.js';
import { ErrorState } from '../kit/ErrorState.js';
import { StatusChip } from '../kit/StatusChip.js';
import { saveCustomSpeciesProfile } from '../../lib/firebase/firestore.js';

export interface SpeciesAdminDrawerProps {
  open: boolean;
  onClose: () => void;
  firestore: Firestore | null;
  onSaved?: (profile: SpeciesProfile) => void;
}

const DEFAULT_CUSTOM: SpeciesProfile = {
  id: 'custom_species',
  name: 'Custom Species',
  temp_min: 24,
  temp_max: 30,
  temp_hyst: 1.5,
  ph_min: 6.5,
  ph_max: 8.5,
  do_min: 4.5,
  do_ideal_max: 6.5,
  do_crit: 2.0,
  do_hyst: 1.0,
  tds_max: 700,
  nh3_caution: 0.02,
  nh3_max: 0.05,
  nh3_lethal: 0.2,
  notes: 'Custom farm profile.',
  confirmed: false,
};

export const SpeciesAdminDrawer: React.FC<SpeciesAdminDrawerProps> = ({
  open,
  onClose,
  firestore,
  onSaved,
}) => {
  const [form, setForm] = useState<SpeciesProfile>(DEFAULT_CUSTOM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  const setNum = (key: keyof SpeciesProfile, val: string) => {
    setForm((prev) => ({ ...prev, [key]: Number(val) }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedId(null);

    const parsed = SpeciesProfileSchema.safeParse(form);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid profile fields');
      return;
    }

    const boundErrors = validateSpeciesProfileBounds(parsed.data);
    if (boundErrors.length > 0) {
      setError(boundErrors.join('; '));
      return;
    }

    if (!firestore) {
      setError('Firestore is not connected.');
      return;
    }

    setSaving(true);
    try {
      const saved = await saveCustomSpeciesProfile(firestore, parsed.data);
      setSavedId(saved.id);
      onSaved?.(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save species profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer open={open} onClose={onClose} title="Admin: Custom Species Profile">
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        {!form.confirmed && (
          <div className="flex items-center gap-2 rounded-md border border-[var(--status-caution-border)] bg-[var(--status-caution-bg)] px-2.5 py-2 text-xs text-[var(--status-caution-fg)]">
            <StatusChip tone="caution" label="Unconfirmed" />
            <span>Reference values: confirm with an expert</span>
          </div>
        )}

        {error && <ErrorState title="Validation error" message={error} />}

        <div className="grid grid-cols-2 gap-2 text-xs">
          <label className="flex flex-col gap-1">
            Profile ID
            <input
              type="text"
              required
              value={form.id}
              onChange={(e) => setForm((p) => ({ ...p, id: e.target.value.trim() }))}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            Display Name
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-sm"
            />
          </label>

          <label className="flex flex-col gap-1">
            Temp Min (°C)
            <input
              type="number"
              step="0.1"
              value={form.temp_min}
              onChange={(e) => setNum('temp_min', e.target.value)}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            Temp Max (°C)
            <input
              type="number"
              step="0.1"
              value={form.temp_max}
              onChange={(e) => setNum('temp_max', e.target.value)}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-sm"
            />
          </label>

          <label className="flex flex-col gap-1">
            DO Crit (mg/L)
            <input
              type="number"
              step="0.1"
              value={form.do_crit}
              onChange={(e) => setNum('do_crit', e.target.value)}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            DO Min (mg/L)
            <input
              type="number"
              step="0.1"
              value={form.do_min}
              onChange={(e) => setNum('do_min', e.target.value)}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-sm"
            />
          </label>

          <label className="flex flex-col gap-1">
            DO Ideal Max (mg/L)
            <input
              type="number"
              step="0.1"
              value={form.do_ideal_max}
              onChange={(e) => setNum('do_ideal_max', e.target.value)}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            TDS Max (ppm)
            <input
              type="number"
              step="10"
              value={form.tds_max}
              onChange={(e) => setNum('tds_max', e.target.value)}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-sm"
            />
          </label>

          <label className="flex flex-col gap-1">
            pH Min
            <input
              type="number"
              step="0.1"
              value={form.ph_min}
              onChange={(e) => setNum('ph_min', e.target.value)}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            pH Max
            <input
              type="number"
              step="0.1"
              value={form.ph_max}
              onChange={(e) => setNum('ph_max', e.target.value)}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-sm"
            />
          </label>

          <label className="flex flex-col gap-1">
            NH3 Max (mg/L)
            <input
              type="number"
              step="0.005"
              value={form.nh3_max}
              onChange={(e) => setNum('nh3_max', e.target.value)}
              className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-sm"
            />
          </label>
          <label className="flex items-center gap-2 pt-4">
            <input
              type="checkbox"
              checked={form.confirmed}
              onChange={(e) => setForm((p) => ({ ...p, confirmed: e.target.checked }))}
            />
            <span>Expert confirmed</span>
          </label>
        </div>

        <label className="flex flex-col gap-1 text-xs">
          Notes
          <textarea
            rows={2}
            value={form.notes}
            onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 text-sm"
          />
        </label>

        {savedId && (
          <StatusChip tone="optimal" label={`Saved profile: ${savedId}`} />
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" variant="primary" size="sm" loading={saving}>
            Save Profile
          </Button>
        </div>
      </form>
    </Drawer>
  );
};
