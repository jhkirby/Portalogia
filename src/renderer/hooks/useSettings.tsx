// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { defaultSettings, type Settings, type SettingsCategory } from '@shared/settings';

/** What `useSettings` hands out. */
export interface SettingsContextValue {
  /** Every setting: the defaults until main has answered (`loaded`). */
  readonly settings: Settings;
  /** Whether `settings` came from main yet. */
  readonly loaded: boolean;
  /**
   * Changes some of one category's settings. Shown at once, then sent to main; if main refuses, the settings go back
   * to what main holds.
   * @returns `null` once saved, or main's reason for refusing it.
   */
  update<C extends SettingsCategory>(category: C, patch: Partial<Settings[C]>): Promise<string | null>;
  /** Puts one category, or every setting, back to the defaults. */
  reset(target: SettingsCategory | 'all'): Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

/**
 * Holds the chrome's copy of the settings: read from main once, then kept up to date by its broadcast, which every
 * window gets for a change made in any of them. Wrap the app in it once.
 */
export function SettingsProvider({ children }: { readonly children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    void window.portalogia.getSettings().then((initial) => {
      if (alive && initial) {
        setSettings(initial);
        setLoaded(true);
      }
    });
    const stop = window.portalogia.onSettingsChanged((next) => {
      setSettings(next);
      setLoaded(true);
    });
    return () => {
      alive = false;
      stop();
    };
  }, []);

  const update = useCallback(async <C extends SettingsCategory>(category: C, patch: Partial<Settings[C]>) => {
    setSettings((current) => ({ ...current, [category]: { ...current[category], ...patch } }));
    const result = await window.portalogia.setSettings(category, patch);
    if (result.ok) {
      setSettings(result.data);
      return null;
    }
    setSettings(await window.portalogia.getSettings());
    return result.message;
  }, []);

  const reset = useCallback(async (target: SettingsCategory | 'all') => {
    const result = await window.portalogia.resetSettings(target);
    if (result.ok) {
      setSettings(result.data);
    }
  }, []);

  const value = useMemo(() => ({ settings, loaded, update, reset }), [settings, loaded, update, reset]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

/** @returns The settings and how to change them. Only inside `SettingsProvider`. */
export function useSettings(): SettingsContextValue {
  const value = useContext(SettingsContext);
  if (!value) {
    throw new Error('useSettings is used outside SettingsProvider');
  }
  return value;
}
