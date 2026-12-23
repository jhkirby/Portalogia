// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

interface SwitchProps {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  /** The setting's name, for assistive technology (the row's label says it on screen). */
  readonly label: string;
  readonly disabled?: boolean;
}

/** An on/off switch: a pill with a knob that slides, filled with the accent while on. */
export function Switch({ checked, onChange, label, disabled = false }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`settings-switch${checked ? ' settings-switch--on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="settings-switch__knob" />
    </button>
  );
}
