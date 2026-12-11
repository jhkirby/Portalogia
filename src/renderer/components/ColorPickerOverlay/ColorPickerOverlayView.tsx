// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import { useEffect, useRef, useState } from 'react';
import type { RGB } from '@shared/color';
import type { ColorPickerSyncPayload } from '@shared/ipc-contract';
import { rgbToHex } from '../../lib/color';
import { ColorFields } from '../ColorFields';
import { ColorWheel } from '../ColorWheel';

/** How many of the most recently picked colors the swatch grid shows — two rows of five (see `.color-picker__recents`' `grid-template-columns`). */
const RECENT_SLOTS = 10;

const FALLBACK_ACCENT: RGB = { r: 26, g: 115, b: 232 };

/**
 * The whole of `color-picker.html`'s own page — `ColorPicker`'s dropdown
 * (hue ring, saturation/value square, recent-color swatches, RGB/hex
 * fields), rendered here instead of in the chrome's own DOM so it can sit
 * visually above the active tab's live `WebContentsView`, appearing
 * instantly, without that view ever needing to be hidden first (see
 * `ColorPickerOverlay` on the main-process side for why a chrome-drawn
 * dropdown can't do either of those).
 *
 * Owns the actual drag/type interaction itself — `localAccent` is this
 * view's own working color, updated immediately on every drag pixel or
 * keystroke for instant feedback, and reported up to the chrome's
 * `ColorPicker` on every change (`changeColor`) so it can apply
 * `--color-accent-rgb` and persist the choice. It only re-seeds
 * `localAccent` from a fresh sync's `accent` on the closed→open
 * transition (tracked via `wasOpenRef`) — once open, this view's own
 * state stays authoritative rather than fighting the round-tripped echo
 * of what it just reported.
 *
 * The square has no separate hue slider: dragging inside it only ever
 * changes saturation/value; `.color-picker__ring` around it is what
 * changes hue instead — same split Photoshop's own picker uses.
 */
export function ColorPickerOverlayView() {
  const [payload, setPayload] = useState<ColorPickerSyncPayload | null>(null);
  const [localAccent, setLocalAccent] = useState<RGB>(FALLBACK_ACCENT);
  const wasOpenRef = useRef(false);

  useEffect(
    () =>
      window.portalogiaColorPicker.onSync((next) => {
        setPayload(next);
        if (next.open && !wasOpenRef.current) {
          setLocalAccent(next.accent);
        }
        wasOpenRef.current = next.open;
      }),
    [],
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        window.portalogiaColorPicker.requestClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  /** Applies a new color locally (instant feedback) and reports it up to the chrome. `commit` (a settle point: pointerup, blur, Enter, or picking a swatch) is what tells the chrome to file it into the recents list — a drag mid-gesture or a mid-keystroke draft doesn't, or the list would fill with noise instead of 10 deliberate choices. */
  const applyColor = (next: RGB, options?: { commit?: boolean }): void => {
    setLocalAccent(next);
    window.portalogiaColorPicker.changeColor(next, options?.commit ?? false);
  };

  if (!payload || !payload.open) {
    return null;
  }

  const recentColors = payload.recentColors;

  return (
    <div className="color-picker__panel" role="dialog" aria-label="Accent color picker">
      <ColorWheel value={localAccent} onChange={(next, commit) => applyColor(next, { commit })} />
      <div className="color-picker__recents">
        {Array.from({ length: RECENT_SLOTS }, (_, index) => recentColors[index] ?? null).map((color, index) => (
          <button
            // Keyed by fixed slot position, not by color identity — a
            // swatch's color changes under a given slot as new picks push
            // older ones along.
            key={index}
            type="button"
            className="color-picker__recent"
            style={color ? { background: rgbToHex(color) } : undefined}
            disabled={!color}
            aria-label={color ? `Recent color ${rgbToHex(color)}` : 'No recent color'}
            onClick={() => color && applyColor(color, { commit: true })}
          />
        ))}
      </div>
      <ColorFields value={localAccent} onChange={(next, commit) => applyColor(next, { commit })} />
    </div>
  );
}
