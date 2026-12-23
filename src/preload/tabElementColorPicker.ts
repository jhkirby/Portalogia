// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-12

import { watchOutsidePress } from './tabElementDropdown';

/** The picker's width, its gap from its swatch, and its square's height. */
const PICKER_WIDTH = 232;
const PICKER_GAP = 4;
const SQUARE_HEIGHT = 140;

/** A colour as the picker works on it: hue (0–360), saturation and value (0–1), and alpha (0–1). */
interface Hsva {
  h: number;
  s: number;
  v: number;
  a: number;
}

/** A checkerboard, under anything that may be see-through. */
const CHECKERS =
  'repeating-conic-gradient(var(--menu-border) 0% 25%, transparent 0% 50%) 0 0 / 10px 10px';

/**
 * The picker's look, in the app's dropdown menus' colours (the `--menu-*` variables on the overlay's host), under
 * `.panel` so the panel's own button and field looks don't reach it.
 */
export const COLOR_PICKER_CSS =
  '.panel .swatch { flex: none; width: 28px; height: 22px; padding: 0; border: 1px solid var(--panel-line); ' +
  `border-radius: 5px; background: ${CHECKERS}; cursor: pointer; overflow: hidden; } ` +
  '.panel .swatch:hover { border-color: var(--menu-border); background: ' + CHECKERS + '; } ' +
  '.panel .swatch[aria-expanded="true"] { outline: 1.5px solid var(--panel-accent); outline-offset: -1px; } ' +
  '.swatch__fill { display: block; width: 100%; height: 100%; } ' +
  `.panel .picker { position: fixed; z-index: 1; box-sizing: border-box; width: ${PICKER_WIDTH}px; ` +
  'display: flex; flex-direction: column; gap: 8px; padding: 8px; background: var(--menu-bg); ' +
  'border: 1px solid var(--menu-border); border-radius: 6px; box-shadow: 0 8px 24px rgba(0,0,0,0.28); ' +
  'animation: menu-fade-in 150ms ease-out both; pointer-events: auto; cursor: default; color: var(--menu-text); } ' +
  `.picker__square { position: relative; height: ${SQUARE_HEIGHT}px; border-radius: 4px; cursor: crosshair; ` +
  'touch-action: none; } ' +
  '.picker__bar { position: relative; height: 12px; border-radius: 6px; cursor: pointer; touch-action: none; } ' +
  '.picker__hue { background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00); } ' +
  // A ring the pointer drags: white with a dark edge, so it shows on any colour.
  '.picker__thumb { position: absolute; width: 12px; height: 12px; margin: -6px 0 0 -6px; border-radius: 50%; ' +
  'border: 2px solid #fff; box-shadow: 0 0 0 1px rgba(0,0,0,0.5), inset 0 0 0 1px rgba(0,0,0,0.3); ' +
  'box-sizing: border-box; pointer-events: none; } ' +
  '.picker__bar .picker__thumb { top: 50%; } ' +
  '.picker__row { display: flex; align-items: center; gap: 6px; } ' +
  `.picker__preview { flex: none; width: 28px; height: 22px; border-radius: 5px; background: ${CHECKERS}; ` +
  'border: 1px solid var(--menu-border); overflow: hidden; box-sizing: border-box; } ' +
  '.picker__preview span { display: block; width: 100%; height: 100%; }';

function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value));
}

/** Reads a CSS colour as `getComputedStyle` gives one (`rgb()`/`rgba()`), or `#rgb`/`#rrggbb`; `null` for any other. */
function parseColor(value: string): { r: number; g: number; b: number; a: number } | null {
  const rgb = value.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+)(%?))?\s*\)/);
  if (rgb) {
    const [, r, g, b, alpha, percent] = rgb;
    const a = alpha === undefined ? 1 : parseFloat(alpha) / (percent ? 100 : 1);
    return { r: Number(r), g: Number(g), b: Number(b), a: clamp(a) };
  }
  const hex = value.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)?.[1];
  if (hex) {
    const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
    return {
      r: parseInt(full.slice(0, 2), 16),
      g: parseInt(full.slice(2, 4), 16),
      b: parseInt(full.slice(4, 6), 16),
      a: 1,
    };
  }
  return null;
}

function rgbToHsva(r: number, g: number, b: number, a: number): Hsva {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const delta = max - Math.min(rn, gn, bn);
  let h = 0;
  if (delta !== 0) {
    if (max === rn) {
      h = 60 * (((gn - bn) / delta) % 6);
    } else if (max === gn) {
      h = 60 * ((bn - rn) / delta + 2);
    } else {
      h = 60 * ((rn - gn) / delta + 4);
    }
  }
  return { h: (h + 360) % 360, s: max === 0 ? 0 : delta / max, v: max, a };
}

function hsvaToRgb({ h, s, v }: Hsva): { r: number; g: number; b: number } {
  const chroma = v * s;
  const x = chroma * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - chroma;
  // The six sixty-degree sectors of the hue circle, each with its own order of the three channels.
  const sectors: readonly [number, number, number][] = [
    [chroma, x, 0],
    [x, chroma, 0],
    [0, chroma, x],
    [0, x, chroma],
    [x, 0, chroma],
    [chroma, 0, x],
  ];
  const [r, g, b] = sectors[Math.min(5, Math.floor(h / 60))]!;
  return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255) };
}

/** A colour as CSS, the way the panel shows computed ones: `rgb()`, or `rgba()` when see-through. */
function toCss(color: Hsva): string {
  const { r, g, b } = hsvaToRgb(color);
  const a = Math.round(color.a * 100) / 100;
  return a >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** `#rrggbb` for a colour, its alpha left out. */
function toHex(color: Hsva): string {
  const { r, g, b } = hsvaToRgb(color);
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The style panel's colour picker, in place of `<input type="color">`, whose picker the system draws in a window of
 * its own: that window closes as soon as the app takes the keyboard back from the page, which it does after any press
 * that isn't in a text box. This one is drawn in the panel, as the app's own menus look: a saturation and brightness
 * square, a hue bar, an opacity bar, and the colour as hex.
 */
export class PanelColorPicker {
  /** The swatch that shows the colour and opens the picker. */
  public readonly button: HTMLButtonElement;
  private readonly fill: HTMLSpanElement;
  private color: Hsva = { h: 0, s: 0, v: 1, a: 1 };
  /** The open picker, and how to redraw it for the current colour. */
  private popup: { readonly root: HTMLElement; readonly update: () => void } | null = null;
  /** Stops watching for a press outside the open picker. */
  private stopWatching: (() => void) | null = null;

  /**
   * @param label What the colour is, for the swatch's accessible name.
   * @param host Where the open picker is put: the panel, so it's drawn over it.
   * @param onPreview Called with each colour while one is being chosen (a drag), to show it without keeping it.
   * @param onCommit Called with the colour chosen, once a drag ends or a hex value is entered.
   */
  public constructor(
    label: string,
    private readonly host: HTMLElement,
    private readonly onPreview: (value: string) => void,
    private readonly onCommit: (value: string) => void,
  ) {
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'swatch';
    this.button.setAttribute('aria-label', `${label} picker`);
    this.button.setAttribute('aria-haspopup', 'dialog');
    this.button.setAttribute('aria-expanded', 'false');
    this.fill = document.createElement('span');
    this.fill.className = 'swatch__fill';
    this.button.appendChild(this.fill);
    this.button.addEventListener('click', () => (this.popup ? this.close() : this.open()));
  }

  /** Shows a colour on the swatch (and in the picker, if open); one it can't read (`transparent`) shows as clear. */
  public set(value: string): void {
    const parsed = parseColor(value);
    this.color = parsed ? rgbToHsva(parsed.r, parsed.g, parsed.b, parsed.a) : { h: 0, s: 0, v: 1, a: 0 };
    this.fill.style.background = toCss(this.color);
    this.popup?.update();
  }

  /** Whether the picker is showing. */
  public get isOpen(): boolean {
    return this.popup !== null;
  }

  /** Opens the picker under the swatch (above it, without room below). */
  public open(): void {
    if (this.popup) {
      return;
    }
    const root = document.createElement('div');
    root.className = 'picker';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', this.button.getAttribute('aria-label') ?? 'Colour');

    const square = document.createElement('div');
    square.className = 'picker__square';
    const squareThumb = this.thumb();
    square.appendChild(squareThumb);
    const hue = document.createElement('div');
    hue.className = 'picker__bar picker__hue';
    hue.setAttribute('aria-label', 'Hue');
    const hueThumb = this.thumb();
    hue.appendChild(hueThumb);
    const alpha = document.createElement('div');
    alpha.className = 'picker__bar';
    alpha.setAttribute('aria-label', 'Opacity');
    const alphaThumb = this.thumb();
    alpha.appendChild(alphaThumb);

    const row = document.createElement('div');
    row.className = 'picker__row';
    const preview = document.createElement('span');
    preview.className = 'picker__preview';
    const previewFill = document.createElement('span');
    preview.appendChild(previewFill);
    const hex = document.createElement('input');
    hex.type = 'text';
    hex.spellcheck = false;
    hex.setAttribute('aria-label', 'Hex');
    row.append(preview, hex);
    root.append(square, hue, alpha, row);

    const update = (): void => {
      const { h, s, v, a } = this.color;
      square.style.background =
        `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${h}, 100%, 50%))`;
      squareThumb.style.left = `${s * 100}%`;
      squareThumb.style.top = `${(1 - v) * 100}%`;
      hueThumb.style.left = `${(h / 360) * 100}%`;
      const opaque = toHex(this.color);
      alpha.style.background = `linear-gradient(to right, transparent, ${opaque}), ${CHECKERS}`;
      alphaThumb.style.left = `${a * 100}%`;
      previewFill.style.background = toCss(this.color);
      this.fill.style.background = toCss(this.color);
      // The hex field being typed in keeps what's typed.
      const shadow = this.host.getRootNode();
      if (!(shadow instanceof ShadowRoot) || shadow.activeElement !== hex) {
        hex.value = a >= 1 ? opaque : toCss(this.color);
      }
    };

    this.drag(square, (x, y) => {
      this.color.s = x;
      this.color.v = 1 - y;
    });
    this.drag(hue, (x) => {
      // Not quite 360: the bar's right end is red again, and a hue of 360 would read back as 0.
      this.color.h = x * 359.9;
    });
    this.drag(alpha, (x) => {
      this.color.a = Math.round(x * 100) / 100;
    });
    const applyHex = (keep: boolean): void => {
      const parsed = parseColor(hex.value);
      if (!parsed) {
        return;
      }
      this.color = rgbToHsva(parsed.r, parsed.g, parsed.b, parsed.a);
      update();
      if (keep) {
        this.onCommit(toCss(this.color));
      } else {
        this.onPreview(toCss(this.color));
      }
    };
    hex.addEventListener('input', () => applyHex(false));
    hex.addEventListener('change', () => applyHex(true));
    hex.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        hex.blur();
      } else if (event.key === 'Escape') {
        event.stopPropagation();
        this.close();
      }
    });

    this.popup = { root, update };
    this.host.appendChild(root);
    this.button.setAttribute('aria-expanded', 'true');
    update();
    const rect = this.button.getBoundingClientRect();
    const height = root.offsetHeight;
    const below = rect.bottom + PICKER_GAP;
    const top = below + height <= window.innerHeight - 8 ? below : Math.max(8, rect.top - PICKER_GAP - height);
    root.style.top = `${top}px`;
    root.style.left = `${clamp(rect.left, 8, window.innerWidth - PICKER_WIDTH - 8)}px`;
    this.stopWatching = watchOutsidePress(
      this.button,
      (path) => path.includes(root) || path.includes(this.button),
      () => this.close(),
    );
  }

  /** Closes the picker, if it's open. */
  public close(): void {
    if (!this.popup) {
      return;
    }
    this.popup.root.remove();
    this.popup = null;
    this.button.setAttribute('aria-expanded', 'false');
    this.stopWatching?.();
    this.stopWatching = null;
  }

  private thumb(): HTMLElement {
    const thumb = document.createElement('span');
    thumb.className = 'picker__thumb';
    return thumb;
  }

  /**
   * Makes an area draggable: a press and every move while held set the colour from where the pointer is (as fractions
   * of the area, 0–1 each way), showing it; letting go keeps it.
   */
  private drag(area: HTMLElement, set: (x: number, y: number) => void): void {
    const at = (event: PointerEvent): void => {
      const rect = area.getBoundingClientRect();
      set(clamp((event.clientX - rect.left) / rect.width), clamp((event.clientY - rect.top) / rect.height));
      this.popup?.update();
      this.onPreview(toCss(this.color));
    };
    area.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) {
        return;
      }
      event.preventDefault();
      at(event);
      // Followed on the window, so a drag carries on past the area's edge (and past the panel's) until let go.
      const move = (moveEvent: PointerEvent): void => at(moveEvent);
      const up = (): void => {
        window.removeEventListener('pointermove', move, true);
        window.removeEventListener('pointerup', up, true);
        window.removeEventListener('pointercancel', up, true);
        this.onCommit(toCss(this.color));
      };
      window.addEventListener('pointermove', move, true);
      window.addEventListener('pointerup', up, true);
      window.addEventListener('pointercancel', up, true);
    });
  }
}
