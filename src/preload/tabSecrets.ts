// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { ipcRenderer } from 'electron';
import type { SecretBoxKind, SecretFill, SecretFillPayload } from '@shared/ipc-contract';

// Filling in a web page's boxes with the secrets saved for that page (the Secrets page's list), once the user clicks or
// tabs into one of them — never on its own. Runs in the page's isolated preload world: the page itself never sees any
// of this, nor the channels. Main decides which page's secrets to send from the tab, never from anything the page says.
//
// Channel names inlined as literals — see `tabZoom.ts` for why. `SecretsController` (main) uses the same strings.
const TabSecretsFill = 'tab-secrets:fill';
const TabSecretsFilled = 'tab-secrets:filled';

/**
 * A page's path as secrets are matched by it: without a trailing `/`. The same as `secretPathOf` in
 * `@shared/secrets`, repeated here as the channel names are: a sandboxed preload can't share a module with main.
 */
function secretPathOf(path: string): string {
  const trimmed = path.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

/** Input types a secret may go in: ones typed into. A hidden, checkbox, file or button input never gets one. */
const TYPED_INPUT_TYPES = new Set(['text', 'password', 'email', 'tel', 'number', 'search', 'url']);

/** The smallest box, in CSS pixels each way, taken as one meant to be seen and typed in (SEC-005). */
const MIN_VISIBLE_PX = 4;

/** Whether an element is a text box this can fill. Checked by tag, not `instanceof`, as `tabEditableFocus.ts` explains. */
function isInput(element: Element | null): element is HTMLInputElement {
  return element?.tagName === 'INPUT';
}

/**
 * Whether a box is plainly on show (SEC-005): not hidden, see-through or shrunk to nothing — itself or any ancestor —
 * and not pushed off the page's left or top edge. A form a script hides, to collect what's filled without being
 * seen, is never filled.
 * @param input The box.
 */
function isVisibleBox(input: HTMLInputElement): boolean {
  if (!TYPED_INPUT_TYPES.has(input.type)) {
    return false;
  }
  if (!input.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true })) {
    return false;
  }
  const rect = input.getBoundingClientRect();
  if (rect.width < MIN_VISIBLE_PX || rect.height < MIN_VISIBLE_PX) {
    return false;
  }
  // Measured against the document, not the window, so a box further down the page still counts.
  const left = rect.right + window.scrollX;
  const top = rect.bottom + window.scrollY;
  return left > 0 && top > 0;
}

// ── Filling ──────────────────────────────────────────────────────────────

/**
 * Whether a box's form sends what's typed to this page's own site (SEC-005): no form, or a form (and every button in
 * it that names its own `formaction`) whose address is on this origin. A login form posting elsewhere is never filled.
 * @param input The box.
 */
function sendsToThisSite(input: HTMLInputElement): boolean {
  const form = input.form;
  if (!form) {
    return true;
  }
  const targets = [form.getAttribute('action'), ...[...form.querySelectorAll('[formaction]')].map((button) => button.getAttribute('formaction'))];
  return targets.every((target) => {
    if (target === null || target.trim() === '') {
      return true;
    }
    try {
      return new URL(target, window.location.href).origin === window.location.origin;
    } catch {
      return false;
    }
  });
}

/** The kind of box a secret goes in, as `SecretState.box` keeps it. */
function boxKindOf(input: HTMLInputElement): SecretBoxKind {
  return input.type === 'password' ? 'password' : 'text';
}

/**
 * Puts a value in a box the way typing would, so a page's own script sees it: through the input's own value setter
 * (a framework like React watches the box's value property and would otherwise miss it), then `input` and `change`.
 * @param input The box.
 * @param value What goes in it.
 */
function fillBox(input: HTMLInputElement, value: string): void {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Whether an element matches a selector; a selector the page can't parse matches nothing. */
function matchesSafely(element: Element, selector: string): boolean {
  try {
    return element.matches(selector);
  } catch {
    return false;
  }
}

/**
 * Whether a secret may go in this box now: one typed into, plainly on show, open for typing, still empty (what's typed
 * is never overwritten), in a form that sends to this site, and — for a secret first filled into a password box —
 * a password box itself.
 */
function canFill(input: HTMLInputElement, fill: SecretFill): boolean {
  return (
    !input.disabled &&
    !input.readOnly &&
    input.value === '' &&
    isVisibleBox(input) &&
    sendsToThisSite(input) &&
    (fill.box !== 'password' || input.type === 'password')
  );
}

/** The secrets main sent for this page, ready for a click; `null` until they come (or on a page that has none). */
let ready: { readonly path: string; readonly fills: readonly SecretFill[] } | null = null;

/**
 * Fills a login once the user has picked one of its boxes (SEC-005): the box itself, if a secret is saved for it, and
 * every other box of the same form with a secret saved for it. A page's own script can't do this: only a real click or
 * Tab, which a script can't make, gets here.
 * @param box The box clicked or tabbed into.
 */
function fillFrom(box: HTMLInputElement): void {
  // Still the page the secrets were sent for: a page's script can change its address without loading another.
  if (!ready || secretPathOf(window.location.pathname) !== ready.path) {
    return;
  }
  const own = ready.fills.find((fill) => matchesSafely(box, fill.element));
  if (!own) {
    return;
  }
  for (const fill of ready.fills) {
    const target =
      fill === own
        ? box
        : [...safeQueryAll(fill.element)].find((element): element is HTMLInputElement => isInput(element) && element !== box && element.form === box.form);
    if (target && canFill(target, fill)) {
      fillBox(target, fill.value);
      if (fill.box === null) {
        ipcRenderer.send(TabSecretsFilled, { id: fill.id, box: boxKindOf(target) });
      }
    }
  }
}

/** Every element a selector finds; none for one the page can't parse. */
function safeQueryAll(selector: string): NodeListOf<Element> | readonly Element[] {
  try {
    return document.querySelectorAll(selector);
  } catch {
    return [];
  }
}

/** When Tab was last pressed, so a box focused straight after it was tabbed into by the user, not by a script. */
let lastTabAt = -Infinity;

/** How soon after Tab a box's focus still counts as the Tab's. */
const TAB_FOCUS_MS = 300;

// Capture phase, so a page's own handlers can't stop the click being seen. `isTrusted` is only ever true for real input.
window.addEventListener(
  'pointerdown',
  (event) => {
    if (event.isTrusted && event.button === 0 && isInput(event.target as Element | null)) {
      fillFrom(event.target as HTMLInputElement);
    }
  },
  true,
);

window.addEventListener(
  'keydown',
  (event) => {
    if (event.isTrusted && event.key === 'Tab') {
      lastTabAt = performance.now();
    }
  },
  true,
);

window.addEventListener(
  'focusin',
  (event) => {
    if (performance.now() - lastTabAt < TAB_FOCUS_MS && isInput(event.target as Element | null)) {
      fillFrom(event.target as HTMLInputElement);
    }
  },
  true,
);

ipcRenderer.on(TabSecretsFill, (_event, payload: SecretFillPayload) => {
  // Sent for the origin main saw; the page may have moved on since. Only ever the tab's own page, never a frame
  // inside it, which may be another site's (SEC-005): main sends to the top frame alone, and this checks it too.
  if (payload.origin !== window.location.origin || window.top !== window) {
    return;
  }
  ready = { path: payload.path, fills: payload.fills };
  // Security → When to fill "as soon as the page loads": the first box with a secret saved for it, once the page has
  // its boxes, stands in for the click.
  if (payload.onLoad === true) {
    const fillNow = (): void => {
      for (const fill of payload.fills) {
        const box = [...safeQueryAll(fill.element)].find(isInputElement);
        if (box) {
          fillFrom(box);
          return;
        }
      }
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fillNow, { once: true });
    } else {
      fillNow();
    }
  }
});

function isInputElement(element: Element): element is HTMLInputElement {
  return isInput(element);
}
