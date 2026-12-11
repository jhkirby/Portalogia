// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import type { TooltipSyncPayload } from '@shared/ipc-contract';
import { computeTooltipOverlayRect } from './tooltipOverlay';

/** How long the pointer rests on an element before its tooltip shows. */
const HOVER_DELAY_MS = 400;

/** What has a tooltip: its text in `data-tooltip`. */
const TOOLTIP_SELECTOR = '.chrome-tooltip[data-tooltip]';

/** The event `showKeyboardTooltip` raises on the document, for `installChromeTooltips` to hear. */
const KEY_HOVER_EVENT = 'portalogia-key-hover';

/**
 * Shows an element's tooltip at once, as if the pointer rested on it: for a button reached with the keyboard (the
 * address bar's arrow keys). `null` takes down a tooltip shown this way, and leaves one the pointer brought up.
 * @param element The element with the tooltip, or `null`.
 */
export function showKeyboardTooltip(element: Element | null): void {
  document.dispatchEvent(new CustomEvent<Element | null>(KEY_HOVER_EVENT, { detail: element }));
}

/**
 * Shows the chrome's tooltips. Any element marked `.chrome-tooltip` with its
 * text in `data-tooltip` gets one after the pointer rests on it for a moment.
 *
 * Every tooltip is drawn by `TooltipOverlay` — a native view the main process
 * stacks above everything in the window, the tab's own page included — rather
 * than inside the chrome's page, where the toolbar, the tab row and the tab's
 * native view could each paint over it. It is placed by `placeTooltip`: above
 * its element, or below where there's no room, and always inside the window.
 *
 * Pressing anywhere, scrolling, a key, or the window losing focus hides it,
 * until the pointer moves onto something else. Call once, at the page's start.
 *
 * The chrome's own page sends each one straight to main. A page in a view of its own (the trace view) passes its own
 * channel instead, and main moves the tooltip by where that view sits in the window (`TraceOverlay`).
 * @param sync Sends a tooltip shown or hidden to main; the chrome's own channel by default.
 */
export function installChromeTooltips(
  sync: (payload: TooltipSyncPayload) => void = (payload) => window.portalogia.syncTooltip(payload),
): void {
  let current: Element | null = null;
  let timer = 0;
  let shown = false;
  // Whether `current` was reached with the keyboard (`showKeyboardTooltip`) rather than the pointer.
  let fromKeyboard = false;

  const hide = (): void => {
    window.clearTimeout(timer);
    timer = 0;
    fromKeyboard = false;
    if (shown) {
      shown = false;
      sync({ visible: false, text: '', rect: null });
    }
  };

  const show = (): void => {
    timer = 0;
    const text = current?.getAttribute('data-tooltip');
    if (!current || !current.isConnected || !text) {
      return;
    }
    const rect = computeTooltipOverlayRect(text, current.getBoundingClientRect(), {
      width: window.innerWidth,
      height: window.innerHeight,
    });
    shown = true;
    sync({ visible: true, text, rect });
  };

  // A button reached with the keyboard: its tooltip at once, with no wait. Raised after the key's own `keydown`, which
  // has already taken down whatever was shown.
  document.addEventListener(KEY_HOVER_EVENT, (event) => {
    const target = event instanceof CustomEvent && event.detail instanceof Element ? event.detail.closest(TOOLTIP_SELECTOR) : null;
    if (!target) {
      if (fromKeyboard) {
        hide();
        current = null;
      }
      return;
    }
    hide();
    current = target;
    fromKeyboard = true;
    show();
  });

  // The innermost element with a tooltip under the pointer; a move within it changes nothing.
  document.addEventListener(
    'pointerover',
    (event) => {
      const target = event.target instanceof Element ? event.target.closest(TOOLTIP_SELECTOR) : null;
      if (target === current) {
        return;
      }
      hide();
      current = target;
      if (target) {
        timer = window.setTimeout(show, HOVER_DELAY_MS);
      }
    },
    true,
  );

  // Leaving the element for something without a tooltip (or the window).
  document.addEventListener(
    'pointerout',
    (event) => {
      const next = event.relatedTarget instanceof Element ? event.relatedTarget.closest(TOOLTIP_SELECTOR) : null;
      if (current && next !== current) {
        hide();
        current = null;
      }
    },
    true,
  );

  // A press, a scroll or a key moves things on: the tooltip goes, and stays gone while the pointer stays put — a
  // button's text often changes with its click ("Hide sidebar" becomes "Show sidebar").
  const dismiss = (): void => hide();
  document.addEventListener('pointerdown', dismiss, true);
  document.addEventListener('wheel', dismiss, { capture: true, passive: true });
  document.addEventListener('scroll', dismiss, true);
  document.addEventListener('keydown', dismiss, true);
  window.addEventListener('blur', () => {
    hide();
    current = null;
  });
}
