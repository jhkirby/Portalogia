// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

/**
 * An 8-bit-per-channel color — shared shape only (the conversion math lives
 * in `src/renderer/lib/color.ts`, renderer-only). Lives in `@shared` rather
 * than there because `ColorPickerOverlay` (main) and `ipc-contract.ts` both
 * need the shape too: it's what crosses the `ColorPickerSync`/
 * `ColorPickerColorChanged` boundary between the chrome and the picker's
 * own overlay `WebContentsView`.
 */
export interface RGB {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

/** A theme's light background is at least this light (HSL lightness, 0–1). */
export const MIN_LIGHT_BACKGROUND = 0.85;

/** Today's accent ("Material blue 600") and chrome backgrounds, as the built-in theme (`settings.ts`). */
export const BUILTIN_PRIMARY: RGB = { r: 26, g: 115, b: 232 };
export const BUILTIN_LIGHT: RGB = { r: 241, g: 243, b: 244 };
export const BUILTIN_DARK: RGB = { r: 32, g: 33, b: 36 };
/** A theme's dark background is at most this light. */
export const MAX_DARK_BACKGROUND = 0.2;

/**
 * HSL lightness: the mean of the brightest and darkest channel, as the colour picker's L shows it.
 * @returns 0 (black) to 1 (white).
 */
export function lightnessOf({ r, g, b }: RGB): number {
  return (Math.max(r, g, b) + Math.min(r, g, b)) / 2 / 255;
}

/** @returns Whether a colour may be a theme's light background (≥ 85%). Rounded as the picker shows it. */
export function isLightEnough(color: RGB): boolean {
  return Math.round(lightnessOf(color) * 100) >= MIN_LIGHT_BACKGROUND * 100;
}

/** @returns Whether a colour may be a theme's dark background (≤ 20%). */
export function isDarkEnough(color: RGB): boolean {
  return Math.round(lightnessOf(color) * 100) <= MAX_DARK_BACKGROUND * 100;
}

/**
 * A colour moved to a lightness within limits, its hue and saturation kept (in HSL): what a theme's background
 * becomes while it's dragged past its limit, so the picker stops at the limit rather than refusing the colour.
 * @param color The colour.
 * @param min The least lightness (0–1).
 * @param max The most lightness (0–1).
 */
export function clampLightness(color: RGB, min: number, max: number): RGB {
  const r = color.r / 255;
  const g = color.g / 255;
  const b = color.b / 255;
  const high = Math.max(r, g, b);
  const low = Math.min(r, g, b);
  const lightness = (high + low) / 2;
  if (lightness >= min && lightness <= max) {
    return color;
  }
  const delta = high - low;
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  let hue = 0;
  if (delta !== 0) {
    if (high === r) {
      hue = ((g - b) / delta) % 6;
    } else if (high === g) {
      hue = (b - r) / delta + 2;
    } else {
      hue = (r - g) / delta + 4;
    }
  }
  const target = Math.min(max, Math.max(min, lightness));
  const chroma = (1 - Math.abs(2 * target - 1)) * saturation;
  const sixth = ((hue % 6) + 6) % 6;
  const x = chroma * (1 - Math.abs((sixth % 2) - 1));
  const sector = Math.floor(sixth);
  const sectors: readonly (readonly [number, number, number])[] = [
    [chroma, x, 0],
    [x, chroma, 0],
    [0, chroma, x],
    [0, x, chroma],
    [x, 0, chroma],
    [chroma, 0, x],
  ];
  const [r1, g1, b1] = sectors[sector] ?? [0, 0, 0];
  const m = target - chroma / 2;
  const channel = (value: number): number => Math.min(255, Math.max(0, Math.round((value + m) * 255)));
  const clamped = { r: channel(r1), g: channel(g1), b: channel(b1) };
  // Rounding to whole channels can land just outside the limit: step once more toward it.
  const reached = lightnessOf(clamped);
  if (reached < min) {
    return { r: Math.min(255, clamped.r + 1), g: Math.min(255, clamped.g + 1), b: Math.min(255, clamped.b + 1) };
  }
  if (reached > max) {
    return { r: Math.max(0, clamped.r - 1), g: Math.max(0, clamped.g - 1), b: Math.max(0, clamped.b - 1) };
  }
  return clamped;
}
