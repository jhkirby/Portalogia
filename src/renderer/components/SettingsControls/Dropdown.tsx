// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-23

import { useMemo } from 'react';
import { UnitSelect } from '../HistoryToolbar/UnitSelect';

interface DropdownProps<T extends string | number> {
  readonly value: T;
  readonly options: readonly { readonly value: T; readonly label: string }[];
  readonly onChange: (value: T) => void;
  readonly label: string;
}

/**
 * A longer list of choices, drawn as the app's other drop-downs are (the History toolbar's `UnitSelect`): its own
 * button, and its list in the app's colours rather than the system's. Its choices may be numbers (minutes, counts),
 * which it hands the list as their positions.
 */
export function Dropdown<T extends string | number>({ value, options, onChange, label }: DropdownProps<T>) {
  const positions = useMemo(
    () => options.map((option, at) => ({ value: String(at), label: option.label })),
    [options],
  );
  const at = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  return (
    <UnitSelect
      label={label}
      value={String(at)}
      options={positions}
      onChange={(position) => {
        const chosen = options[Number(position)];
        if (chosen) {
          onChange(chosen.value);
        }
      }}
    />
  );
}
