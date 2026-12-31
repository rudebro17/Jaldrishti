import React from 'react';

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  id?: string;
}

export const Toggle: React.FC<ToggleProps> = ({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  id,
}) => {
  const generatedId = React.useId();
  const controlId = id ?? generatedId;

  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={controlId} className="flex flex-col cursor-pointer select-none">
        <span className="text-sm font-medium text-[var(--text-primary)]">{label}</span>
        {description && (
          <span className="text-xs text-[var(--text-secondary)]">{description}</span>
        )}
      </label>
      <button
        id={controlId}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`ui-transition relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border p-0.5 disabled:opacity-50 disabled:cursor-not-allowed ${
          checked
            ? 'bg-[var(--brand-primary)] border-transparent'
            : 'bg-[var(--bg-surface-muted)] border-[var(--border-strong)]'
        }`}
      >
        <span
          className={`ui-transition inline-block h-4 w-4 rounded-full ${
            checked
              ? 'translate-x-5 bg-[var(--brand-primary-fg)]'
              : 'translate-x-0 bg-[var(--text-secondary)]'
          }`}
        />
      </button>
    </div>
  );
};
