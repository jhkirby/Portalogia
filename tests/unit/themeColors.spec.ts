// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-23

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import {
  BUILTIN_DARK,
  BUILTIN_LIGHT,
  clampLightness,
  isDarkEnough,
  isLightEnough,
  lightnessOf,
  type RGB,
} from '../../src/shared/color';
import { mixToward, SURFACE_MIXES } from '../../src/renderer/lib/themeColors';

const COLORS_CSS = readFileSync(
  fileURLToPath(new URL('../../src/renderer/styles/tokens/colors.css', import.meta.url)),
  'utf-8',
);

/** The rules of one mode's block in colors.css. */
function block(mode: 'light' | 'dark'): string {
  const start = COLORS_CSS.indexOf(`:root[data-theme='${mode}'] {`);
  return COLORS_CSS.slice(start, COLORS_CSS.indexOf('\n}', start));
}

function within(actual: RGB, expected: RGB, tolerance: number): boolean {
  return (['r', 'g', 'b'] as const).every((key) => Math.abs(actual[key] - expected[key]) <= tolerance);
}

test.describe('theme colours', () => {
  test("the built-in theme gives back the app's old greys, within 3 of each channel", () => {
    for (const [mode, mixes] of Object.entries(SURFACE_MIXES)) {
      const background = mode === 'light' ? BUILTIN_LIGHT : BUILTIN_DARK;
      for (const [token, mix] of Object.entries(mixes)) {
        const derived = mixToward(background, mix.toward, mix.percent);
        expect(within(derived, mix.was, 3), `${mode} ${token}: ${JSON.stringify(derived)}`).toBe(true);
      }
    }
  });

  test('colors.css mixes each surface exactly as SURFACE_MIXES says', () => {
    for (const mode of ['light', 'dark'] as const) {
      const rules = block(mode);
      for (const [token, mix] of Object.entries(SURFACE_MIXES[mode])) {
        expect(rules).toContain(`${token}: color-mix(in srgb, var(--color-chrome-bg), ${mix.toward} ${mix.percent}%);`);
      }
      // Each mode's background comes from the theme, falling back to the built-in one.
      const fallback = mode === 'light' ? BUILTIN_LIGHT : BUILTIN_DARK;
      expect(rules).toContain(
        `--color-chrome-bg: rgb(var(--theme-${mode}-rgb, ${fallback.r}, ${fallback.g}, ${fallback.b}));`,
      );
    }
  });

  test('a background dragged past its limit stops at the limit, its hue kept', () => {
    const samples: RGB[] = [
      { r: 26, g: 115, b: 232 },
      { r: 200, g: 30, b: 30 },
      { r: 0, g: 0, b: 0 },
      { r: 255, g: 255, b: 255 },
      { r: 120, g: 200, b: 90 },
    ];
    for (const sample of samples) {
      const light = clampLightness(sample, 0.85, 1);
      const dark = clampLightness(sample, 0, 0.2);
      expect(isLightEnough(light), `light ${JSON.stringify(sample)} → ${JSON.stringify(light)}`).toBe(true);
      expect(isDarkEnough(dark), `dark ${JSON.stringify(sample)} → ${JSON.stringify(dark)}`).toBe(true);
      // Pushed only as far as the limit, not to white or black.
      if (lightnessOf(sample) < 0.85) {
        expect(Math.round(lightnessOf(light) * 100)).toBe(85);
      }
    }
    // The blue stays a blue: its strongest channel is still blue.
    const blue = clampLightness({ r: 26, g: 115, b: 232 }, 0.85, 1);
    expect(blue.b).toBeGreaterThan(blue.r);
    // A colour already within its limits comes back as it was.
    expect(clampLightness(BUILTIN_LIGHT, 0.85, 1)).toEqual(BUILTIN_LIGHT);
    expect(clampLightness(BUILTIN_DARK, 0, 0.2)).toEqual(BUILTIN_DARK);
  });
});
