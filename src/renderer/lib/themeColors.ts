// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

// Not `@shared/settings` (its schemas bring zod into every overlay page): the built-in colours live in `color.ts`.
import { BUILTIN_DARK, BUILTIN_LIGHT, type RGB } from '@shared/color';
import type { Theme } from '@shared/settings';

/**
 * The theme in use, as every one of the app's pages applies it. The chrome writes it (`useThemeColors`, from
 * Settings → Color) to `localStorage`, and every other page (overlays, the Markdown and PDF tabs) follows it through
 * the `storage` event (`watchAccentColor`), as the accent always has.
 */
export interface StoredThemeColors {
  readonly light: RGB;
  readonly dark: RGB;
  readonly backgroundsEnabled: boolean;
  readonly backgroundSpeed: number;
}

export const THEME_COLORS_STORAGE_KEY = 'portalogia-theme-colors';

export const DEFAULT_THEME_COLORS: StoredThemeColors = {
  light: BUILTIN_LIGHT,
  dark: BUILTIN_DARK,
  backgroundsEnabled: true,
  backgroundSpeed: 1,
};

/**
 * How each surface is mixed from its mode's background in `colors.css` (`color-mix(in srgb, bg, <toward> <amount>%)`),
 * chosen so the built-in theme gives back the greys the app had before themes (within 3 of each channel).
 */
export const SURFACE_MIXES = {
  light: {
    '--color-tab-hover-bg': { toward: 'black', percent: 5.2, was: { r: 228, g: 230, b: 231 } },
    '--color-grip-active-bg': { toward: 'black', percent: 18.1, was: { r: 194, g: 198, b: 202 } },
    '--color-chrome-border': { toward: 'black', percent: 10.2, was: { r: 215, g: 217, b: 219 } },
  },
  dark: {
    '--color-chrome-border': { toward: 'white', percent: 13.1, was: { r: 60, g: 64, b: 67 } },
    '--color-grip-active-bg': { toward: 'white', percent: 19.9, was: { r: 74, g: 77, b: 82 } },
    '--color-tab-bg-active': { toward: 'white', percent: 9.4, was: { r: 53, g: 54, b: 58 } },
    '--color-panel-bg': { toward: 'white', percent: 5.8, was: { r: 45, g: 46, b: 49 } },
    '--color-address-bg': { toward: 'white', percent: 7.1, was: { r: 48, g: 49, b: 52 } },
  },
} as const;

/** A background mixed toward black or white, as `color-mix(in srgb, …)` does. */
export function mixToward(background: RGB, toward: 'black' | 'white', percent: number): RGB {
  const target = toward === 'black' ? 0 : 255;
  const t = percent / 100;
  const mix = (channel: number): number => Math.round(channel * (1 - t) + target * t);
  return { r: mix(background.r), g: mix(background.g), b: mix(background.b) };
}

/** `r, g, b`, as the CSS custom properties take a colour. */
function triplet({ r, g, b }: RGB): string {
  return `${r}, ${g}, ${b}`;
}

/** Puts a theme's colours on a page: the accent and both backgrounds, on `<html>`. */
export function applyThemeColors(
  primary: RGB,
  colors: StoredThemeColors,
  root: HTMLElement = document.documentElement,
): void {
  root.style.setProperty('--color-accent-rgb', triplet(primary));
  root.style.setProperty('--theme-light-rgb', triplet(colors.light));
  root.style.setProperty('--theme-dark-rgb', triplet(colors.dark));
}

function isRgb(value: unknown): value is RGB {
  return (
    typeof value === 'object' &&
    value !== null &&
    ['r', 'g', 'b'].every((key) => {
      const channel = (value as Record<string, unknown>)[key];
      return typeof channel === 'number' && channel >= 0 && channel <= 255;
    })
  );
}

/** @returns The stored theme colours, or the built-in theme's if there are none (or they don't read). */
export function readThemeColors(): StoredThemeColors {
  try {
    const raw = localStorage.getItem(THEME_COLORS_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (typeof parsed !== 'object' || parsed === null) {
      return DEFAULT_THEME_COLORS;
    }
    const fields = parsed as Record<string, unknown>;
    return {
      light: isRgb(fields['light']) ? fields['light'] : DEFAULT_THEME_COLORS.light,
      dark: isRgb(fields['dark']) ? fields['dark'] : DEFAULT_THEME_COLORS.dark,
      backgroundsEnabled: fields['backgroundsEnabled'] !== false,
      backgroundSpeed:
        typeof fields['backgroundSpeed'] === 'number' && fields['backgroundSpeed'] > 0 ? fields['backgroundSpeed'] : 1,
    };
  } catch {
    return DEFAULT_THEME_COLORS;
  }
}

/** Stores the theme colours for the other pages (chrome only). Writes only on a change, so no needless events. */
export function writeThemeColors(colors: StoredThemeColors): void {
  try {
    const next = JSON.stringify(colors);
    if (localStorage.getItem(THEME_COLORS_STORAGE_KEY) !== next) {
      localStorage.setItem(THEME_COLORS_STORAGE_KEY, next);
    }
  } catch {
    // Storage can be unavailable; the chrome still shows the theme, only the overlays keep the last one.
  }
}

/** The theme with this id, or the first (the built-in one) if there's none. */
export function activeTheme(themes: readonly Theme[], id: string): Theme | undefined {
  return themes.find((theme) => theme.id === id) ?? themes[0];
}
