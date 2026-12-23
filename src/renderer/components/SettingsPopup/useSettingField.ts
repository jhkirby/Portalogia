// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-22

import { useMemo } from 'react';
import { defaultSettings, type Settings, type SettingsCategory } from '@shared/settings';
import { useSettings } from '../../hooks/useSettings';

/** One setting as a row binds it: its value, how to change it, and whether (and how) it goes back to its default. */
export interface SettingField<T> {
  readonly value: T;
  readonly set: (value: T) => void;
  /** Whether it differs from its default: the row then shows its reset icon. */
  readonly changed: boolean;
  readonly reset: () => void;
}

/** Compared by value, so a list or an object that equals its default doesn't count as changed. */
function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * One setting of one category, for a `SettingRow` and its control. A change is shown at once and saved by main
 * (`useSettings().update`); main refusing it puts the value back.
 * @param category The category it's in.
 * @param key Its name there.
 */
export function useSettingField<C extends SettingsCategory, K extends keyof Settings[C] & string>(
  category: C,
  key: K,
): SettingField<Settings[C][K]> {
  const { settings, update } = useSettings();
  const defaults = useMemo(defaultSettings, []);
  const value = settings[category][key];
  const fallback = defaults[category][key];
  const set = (next: Settings[C][K]): void => {
    void update(category, { [key]: next } as unknown as Partial<Settings[C]>);
  };
  return { value, set, changed: !same(value, fallback), reset: () => set(fallback) };
}
