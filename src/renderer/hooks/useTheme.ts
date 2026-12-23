// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ThemePreference } from '@shared/ipc-contract';
import { migrateLegacyKey } from '../lib/legacyStorage';
import { applyTheme } from '../lib/themeFade';
import { useSettings } from './useSettings';

export type Theme = ThemePreference;

const STORAGE_KEY = 'portalogia-theme';

migrateLegacyKey(STORAGE_KEY);

/**
 * Reads back a theme the user previously toggled to, or — on first ever
 * launch, before there's anything stored — falls back to dark, the
 * setting's default.
 */
function getInitialTheme(): Theme {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') {
      return stored;
    }
  } catch {
    // Storage can throw in a locked-down environment (e.g. site data
    // disabled) — fall through to the default below.
  }
  return 'dark';
}

/**
 * Owns the app's light/dark theme: persisted across launches, reflected
 * onto `<html data-theme>` for `colors.css`'s
 * `[data-theme="dark"]`/`[data-theme="light"]` rules to pick up, and
 * reported to main (`setNativeTheme`) so `nativeTheme.themeSource` — and
 * native-rendered content that follows it, like the `portalogia://home`
 * page — stays in sync too. Toggleable from the toolbar's theme button and
 * from Ctrl+D (a menu accelerator, not a renderer `keydown` listener —
 * same reasoning as `onOpenTabSearch`/`onFocusAddressBar`: the chrome
 * window can lose OS focus to whichever tab's `WebContentsView` the user
 * last clicked into, which a renderer-level listener would miss).
 *
 * A toggle fades: main first lays a snapshot of the window over it
 * (`prepareThemeFade`), the theme switches underneath, and the snapshot
 * fades away. A second toggle while the first is still being prepared is
 * ignored.
 *
 * The choice is Settings → Color's `color.mode` (light or dark, dark by default),
 * shared by every window; a toggle writes it, and a change from any
 * window or the Settings popup switches with the same fade. `localStorage` keeps
 * the last theme shown only so the first paint, before the settings have
 * arrived, is already in it.
 */
export function useTheme(): { theme: Theme; toggleTheme: () => void } {
  const [theme, setTheme] = useState<Theme>(getInitialTheme);

  const { settings, loaded, update } = useSettings();
  const wanted: Theme = settings.color.mode;

  // Switches to the wanted theme, faded, once the settings are in; one switch at a time.
  const switchingRef = useRef(false);
  useEffect(() => {
    if (!loaded || wanted === theme || switchingRef.current) {
      return;
    }
    switchingRef.current = true;
    void window.portalogia
      .prepareThemeFade()
      .catch(() => {})
      .finally(() => {
        switchingRef.current = false;
        setTheme(wanted);
      });
  }, [loaded, wanted, theme]);

  const toggleTheme = useCallback(() => {
    if (!switchingRef.current) {
      void update('color', { mode: theme === 'dark' ? 'light' : 'dark' });
    }
  }, [theme, update]);

  // `useLayoutEffect` rather than `useEffect` so the attribute (and thus
  // the right theme's colors) is in place before the browser paints,
  // rather than flashing the other theme for a frame right after mount.
  useLayoutEffect(() => {
    // Crossfaded, not switched at once (`applyTheme`); the first theme, on mount, just applies.
    applyTheme(theme, { snapshot: true });
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Best-effort persistence — a locked-down environment just means
      // the choice doesn't survive a relaunch, not a functional break.
    }
    window.portalogia.setNativeTheme(theme);
  }, [theme]);

  useEffect(() => window.portalogia.onToggleTheme(toggleTheme), [toggleTheme]);

  return { theme, toggleTheme };
}
