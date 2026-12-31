import React from 'react';
import type { SpeciesProfile } from '@jaldrishti/core';
import { Button } from '../kit/Button.js';
import { Dialog } from '../kit/Dialog.js';
import { StatusChip } from '../kit/StatusChip.js';

export interface SpeciesConfirmDialogProps {
  open: boolean;
  targetSpecies: SpeciesProfile | null;
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export const SpeciesConfirmDialog: React.FC<SpeciesConfirmDialogProps> = ({
  open,
  targetSpecies,
  saving,
  error,
  onCancel,
  onConfirm,
}) => {
  if (!targetSpecies) return null;

  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title="Switch Active Species"
      description="Confirming writes new thresholds to RTDB active_config and increments config version."
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" loading={saving} onClick={onConfirm}>
            Confirm & Sync
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div>
          <p className="font-display text-sm font-semibold text-[var(--text-primary)]">
            {targetSpecies.name}
          </p>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{targetSpecies.notes}</p>
        </div>

        {!targetSpecies.confirmed && (
          <div className="flex items-center gap-2 rounded-md border border-[var(--status-caution-border)] bg-[var(--status-caution-bg)] px-2.5 py-2 text-xs text-[var(--status-caution-fg)]">
            <StatusChip tone="caution" label="Unconfirmed" />
            <span>Reference values: confirm with an expert</span>
          </div>
        )}

        <dl className="grid grid-cols-2 gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-2.5 text-xs tabular-nums">
          <div>
            <dt className="text-[var(--text-secondary)]">Temp ideal</dt>
            <dd className="font-semibold">
              {targetSpecies.temp_min}–{targetSpecies.temp_max} °C
            </dd>
          </div>
          <div>
            <dt className="text-[var(--text-secondary)]">DO min / crit</dt>
            <dd className="font-semibold">
              {targetSpecies.do_min} / {targetSpecies.do_crit} mg/L
            </dd>
          </div>
          <div>
            <dt className="text-[var(--text-secondary)]">pH ideal</dt>
            <dd className="font-semibold">
              {targetSpecies.ph_min}–{targetSpecies.ph_max}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--text-secondary)]">TDS / NH3 max</dt>
            <dd className="font-semibold">
              {targetSpecies.tds_max} ppm / {targetSpecies.nh3_max} mg/L
            </dd>
          </div>
        </dl>

        {error && (
          <p role="alert" className="text-xs font-medium text-[var(--status-critical-fg)]">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
};
