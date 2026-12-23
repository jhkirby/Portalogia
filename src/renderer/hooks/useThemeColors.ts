// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-23

import { useEffect, useLayoutEffect } from 'react';
import { BUILTIN_PRIMARY } from '@shared/color';
import { rgbEquals } from '../lib/color';
import { ACCENT_STORAGE_KEY, readStoredAccent } from '../lib/accentStorage';
import { activeTheme, applyThemeColors, writeThemeColors } from '../lib/themeColors';
import { useSettings } from './useSettings';

/** The id of the theme made from an accent chosen before themes existed. */
const MIGRATED_THEME_ID = 'migrated-accent';

/**
 * Applies the theme in use (Settings → Color) to the chrome: the accent and both backgrounds on `<html>`, stored for
 * the other pages to follow (`watchAccentColor`), and the accent sent to main, which colours the tabs' own pages with
 * it (selection, the highlighter, the pen, comments). Call once, in the chrome's `App`.
 *
 * The first time the settings arrive, an accent chosen with the old picker (in `localStorage`) becomes a theme of its
 * own, in use, so nobody's colour changes under them.
 */
export function useThemeColors(): void {
  const { settings, loaded, update } = useSettings();
  const color = settings.color;
  const theme = activeTheme(color.themes, color.activeThemeId);
  const primary = theme?.primary ?? BUILTIN_PRIMARY;

  useLayoutEffect(() => {
    if (!theme) {
      return;
    }
    const stored = {
      light: theme.light,
      dark: theme.dark,
      backgroundsEnabled: color.backgroundsEnabled,
      backgroundSpeed: color.backgroundSpeed,
    };
    applyThemeColors(theme.primary, stored);
    writeThemeColors(stored);
    try {
      const accent = JSON.stringify(theme.primary);
      if (localStorage.getItem(ACCENT_STORAGE_KEY) !== accent) {
        localStorage.setItem(ACCENT_STORAGE_KEY, accent);
      }
    } catch {
      // Storage unavailable: the overlays keep the last accent.
    }
  }, [theme, color.backgroundsEnabled, color.backgroundSpeed]);

  useEffect(() => {
    window.portalogia.setAccentColor(primary);
  }, [primary]);

  useEffect(() => {
    if (!loaded || settings.migrated) {
      return;
    }
    const old = readStoredAccent();
    if (old && !rgbEquals(old, BUILTIN_PRIMARY) && !color.themes.some((each) => each.id === MIGRATED_THEME_ID)) {
      const builtin = color.themes[0];
      if (builtin) {
        void update('color', {
          themes: [...color.themes, { ...builtin, id: MIGRATED_THEME_ID, name: 'My Colours', primary: old }],
          activeThemeId: MIGRATED_THEME_ID,
        });
      }
    }
    window.portalogia.markSettingsMigrated();
  }, [loaded, settings.migrated, color.themes, update]);
}
