// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { useMemo, useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import type { RGB } from '@shared/color';
import { hslToHsv, hsvToHsl, hsvToRgb, hueToRgb, rgbEquals, rgbToHex, rgbToHsv, type HSV } from '../../lib/color';

/** Matches `.color-picker__wheel`'s own `width`/`height` in color-wheel.css — needed here too for the ring thumb's trig (see `ringThumb` below). */
const WHEEL_SIZE_PX = 192;
/** Matches `.color-picker__ring`'s own thickness (the gap between `.color-picker__wheel`'s edge and `.color-picker__square-well`'s inset) — half of it is the ring thumb's orbit radius. */
const RING_THICKNESS_PX = 16;
const RING_RADIUS_PX = WHEEL_SIZE_PX / 2 - RING_THICKNESS_PX / 2;

interface ColorWheelProps {
  /** The current color; the wheel is fully controlled by it. */
  readonly value: RGB;
  /**
   * Called with every new color as it's dragged. `commit` is true at a settle
   * point (pointer released) — a drag mid-gesture isn't one.
   */
  readonly onChange: (next: RGB, commit: boolean) => void;
  /**
   * The HSL lightness the colour must keep within (a theme's light background ≥ 0.85, dark ≤ 0.2). The square then
   * shows only those colours: saturation across, lightness from `max` at the top to `min` at the bottom.
   */
  readonly lightness?: { readonly min: number; readonly max: number };
}

/** One row of the limited square: grey to the hue's most saturated, at one lightness. */
function row(hue: number, lightness: number): string {
  const at = (saturation: number): string => `hsl(${hue} ${saturation}% ${lightness * 100}%)`;
  return `linear-gradient(to right, ${at(0)}, ${at(100)})`;
}

/**
 * The hue ring with the saturation/value square inside it — the picker the
 * accent color's dropdown and the workspace editor both use. The square has
 * no hue slider of its own: dragging inside it only changes saturation and
 * value, while the ring around it changes hue — the same split Photoshop's
 * picker uses.
 */
export function ColorWheel({ value, onChange, lightness }: ColorWheelProps) {
  const wheelRef = useRef<HTMLDivElement>(null);
  const squareRef = useRef<HTMLDivElement>(null);
  // The exact colour last chosen here: a byte per channel can't hold a dark colour's hue and saturation precisely
  // (near black, barely at all), so while the value is still what this chose, the thumbs stay where they were put.
  const chosenRef = useRef<{ rgb: RGB; hsv: HSV } | null>(null);

  const {
    h: hue,
    s,
    v,
  } = useMemo(() => {
    const chosen = chosenRef.current;
    return chosen && rgbEquals(chosen.rgb, value) ? chosen.hsv : rgbToHsv(value);
  }, [value]);
  const choose = (hsv: HSV, commit: boolean): void => {
    const rgb = hsvToRgb(hsv);
    chosenRef.current = { rgb, hsv };
    onChange(rgb, commit);
  };
  const hsl = hsvToHsl({ h: hue, s, v });
  const hueColor = useMemo(() => rgbToHex(hueToRgb(hue)), [hue]);
  const ringThumb = useMemo(() => {
    const angleRad = (hue * Math.PI) / 180;
    return {
      left: WHEEL_SIZE_PX / 2 + RING_RADIUS_PX * Math.sin(angleRad),
      top: WHEEL_SIZE_PX / 2 - RING_RADIUS_PX * Math.cos(angleRad),
    };
  }, [hue]);

  const updateFromSquarePointer = (event: ReactPointerEvent<HTMLDivElement>, commit: boolean): void => {
    const rect = squareRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) {
      return;
    }
    const x = Math.min(rect.width, Math.max(0, event.clientX - rect.left)) / rect.width;
    const y = Math.min(rect.height, Math.max(0, event.clientY - rect.top)) / rect.height;
    if (lightness) {
      choose(hslToHsv({ h: hue, s: x, l: lightness.max - y * (lightness.max - lightness.min) }), commit);
    } else {
      choose({ h: hue, s: x, v: 1 - y }, commit);
    }
  };

  const handleSquarePointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    // Routes subsequent move/up events to this element even once the
    // pointer strays outside it mid-drag — no document-level listeners
    // needed to keep tracking a fast drag that overshoots the square.
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromSquarePointer(event, false);
  };

  const handleSquarePointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.buttons !== 1) {
      return;
    }
    updateFromSquarePointer(event, false);
  };

  /** Angle of the pointer around `.color-picker__wheel`'s own center, 0–360° clockwise from the top — matches `.color-picker__ring`'s `conic-gradient`, which also starts at the top and runs clockwise by CSS default, so this angle is directly usable as a hue. */
  const updateFromRingPointer = (event: ReactPointerEvent<HTMLDivElement>, commit: boolean): void => {
    const rect = wheelRef.current?.getBoundingClientRect();
    if (!rect) {
      return;
    }
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    let angle = (Math.atan2(dx, -dy) * 180) / Math.PI;
    if (angle < 0) {
      angle += 360;
    }
    // Only hue changes — the square's own saturation/value stay exactly
    // where they were.
    choose({ h: angle, s, v }, commit);
  };

  const handleRingPointerDown = (event: ReactPointerEvent<HTMLDivElement>): void => {
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromRingPointer(event, false);
  };

  const handleRingPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.buttons !== 1) {
      return;
    }
    updateFromRingPointer(event, false);
  };

  return (
    <div ref={wheelRef} className="color-picker__wheel">
      <div
        className="color-picker__ring"
        onPointerDown={handleRingPointerDown}
        onPointerMove={handleRingPointerMove}
        onPointerUp={(event) => updateFromRingPointer(event, true)}
      >
        <div className="color-picker__ring-thumb" style={ringThumb} aria-hidden="true" />
      </div>
      <div className="color-picker__square-well">
        <div
          ref={squareRef}
          className={`color-picker__square${lightness ? ' color-picker__square--limited' : ''}`}
          style={
            (lightness
              ? {
                  // Within a range that doesn't cross 50%, HSL is linear in both saturation and lightness: the
                  // bottom row (the least lightness) under the top row (the most), faded in from below.
                  '--picker-bottom-row': row(hue, lightness.min),
                  '--picker-top-row': row(hue, lightness.max),
                }
              : { '--picker-hue-color': hueColor }) as unknown as CSSProperties
          }
          onPointerDown={handleSquarePointerDown}
          onPointerMove={handleSquarePointerMove}
          onPointerUp={(event) => updateFromSquarePointer(event, true)}
        >
          <div
            className="color-picker__square-thumb"
            style={
              lightness
                ? {
                    left: `${Math.min(1, Math.max(0, hsl.s)) * 100}%`,
                    top: `${Math.min(1, Math.max(0, (lightness.max - hsl.l) / (lightness.max - lightness.min || 1))) * 100}%`,
                  }
                : { left: `${s * 100}%`, top: `${(1 - v) * 100}%` }
            }
            aria-hidden="true"
          />
        </div>
      </div>
    </div>
  );
}
