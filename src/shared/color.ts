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
