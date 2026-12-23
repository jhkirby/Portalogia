// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-12

import { ipcRenderer } from 'electron';

// Hardcoded rather than imported from `@shared/ipc-contract`: this module is folded into `tabZoom.ts`'s sandboxed
// preload bundle. `src/main/browser/ElementEditController.ts` holds the other side. Keep in sync by hand.
const ElementEditReport = 'element-edit:report';
const ElementEditRestore = 'element-edit:restore';
const ElementEditMirror = 'element-edit:mirror';
const ElementEditClear = 'element-edit:clear';
const ElementEditUndo = 'element-edit:undo';
const ElementEditRedo = 'element-edit:redo';

/** The app's own overlays all have ids starting so: never part of an element's path, and never edited. */
const OWN_ID_PREFIX = 'portalogia-';
/** How much of an element's text (or `src`/`href`) identifies it again on a fresh load. */
const FINGERPRINT_LENGTH = 120;
/** How long after a load edits whose elements aren't there yet are still looked for, as a page fills itself in. */
const RESTORE_WINDOW_MS = 15000;

/** One element's edits, as saved by main (`ElementEditStore`). */
export interface ElementEdit {
  readonly key: string;
  readonly tag: string;
  readonly fingerprint: string;
  readonly hidden: boolean;
  readonly styles: Readonly<Record<string, string>>;
  readonly text: string | null;
}

/** How an element looked before it was first edited, to put it back on undo or Revert. */
interface Original {
  readonly style: string | null;
  readonly text: string | null;
  readonly fingerprint: string;
}

/** One step of the undo history: an element's edits before and after. */
interface HistoryStep {
  readonly key: string;
  readonly before: ElementEdit | null;
  readonly after: ElementEdit | null;
}

/** Every edited element's edits, by key. */
const edits = new Map<string, ElementEdit>();
/** The element each key was found at. */
const elementsByKey = new Map<string, Element>();
const originals = new WeakMap<Element, Original>();
/** Restored edits whose elements the page hasn't made yet. */
let pending: ElementEdit[] = [];
let pendingObserver: MutationObserver | null = null;
let pendingTimer: number | null = null;
let undoStack: HistoryStep[] = [];
let redoStack: HistoryStep[] = [];
/** Told after every change, so the Element Selector redraws its boxes and panel. */
const listeners = new Set<() => void>();

/** Whether an element is one of the app's own overlays. */
export function isOwnElement(element: Element): boolean {
  return element.id.startsWith(OWN_ID_PREFIX);
}

/** Text with its runs of white space made single spaces, as a fingerprint compares it. */
function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** What identifies an element besides its place: its text, or with none its `src` or `href`. */
function fingerprintOf(element: Element): string {
  const text = normalize(element.textContent ?? '');
  const identity = text || element.getAttribute('src') || element.getAttribute('href') || '';
  return identity.slice(0, FINGERPRINT_LENGTH);
}

/** An element's children that are the page's, not the app's overlays. */
function pageChildren(parent: Element): Element[] {
  return Array.from(parent.children).filter((child) => !isOwnElement(child));
}

/**
 * The element's path through the page, from the nearest ancestor with an id the page uses only once (or from
 * `<html>`): `#main/div:2/p:0` is the first `<p>` in the third `<div>` in `#main`. Counted among the page's own
 * elements only, so the app's overlays never shift it.
 */
export function keyFor(element: Element): string {
  const parts: string[] = [];
  for (let node: Element | null = element; node && node !== document.documentElement; node = node.parentElement) {
    const id = node.id;
    if (id && !isOwnElement(node) && document.querySelectorAll(`#${CSS.escape(id)}`).length === 1) {
      parts.unshift(`#${encodeURIComponent(id)}`);
      return parts.join('/');
    }
    const parent: Element | null = node.parentElement;
    if (!parent) {
      break;
    }
    const sameTag = pageChildren(parent).filter((child) => child.tagName === node!.tagName);
    parts.unshift(`${node.tagName.toLowerCase()}:${sameTag.indexOf(node)}`);
  }
  return parts.join('/');
}

/** The element a key names on this page, or `null` if the page has nothing there. */
function resolveKey(key: string): Element | null {
  let node: Element | null = document.documentElement;
  for (const part of key.split('/')) {
    if (!node) {
      return null;
    }
    if (part.startsWith('#')) {
      node = document.getElementById(decodeURIComponent(part.slice(1)));
      continue;
    }
    const [tag, index] = part.split(':');
    const matches: Element[] = pageChildren(node).filter((child) => child.tagName.toLowerCase() === tag);
    node = matches[Number(index)] ?? null;
  }
  return node === document.documentElement ? null : node;
}

/** Whether an element's text has no elements in it to lose: only text (and line breaks), and some of it. */
export function canEditText(element: Element): boolean {
  if (!(element instanceof HTMLElement) || normalize(element.textContent ?? '') === '') {
    return false;
  }
  return Array.from(element.children).every((child) => child.tagName === 'BR');
}

/** The element's edits, or `null` if it has none. */
export function editOf(element: Element): ElementEdit | null {
  const key = keyOfElement(element);
  return key ? (edits.get(key) ?? null) : null;
}

/** The key an element was edited under, if it was. */
function keyOfElement(element: Element): string | null {
  for (const [key, found] of elementsByKey) {
    if (found === element) {
      return key;
    }
  }
  return null;
}

/**
 * Notes how an element looked before its first edit, once. Call before changing an element in place (its text being
 * typed over), so the page's own version is what's kept as the original.
 */
export function rememberOriginal(element: Element): Original {
  let original = originals.get(element);
  if (!original) {
    original = {
      style: element.getAttribute('style'),
      text: canEditText(element) ? (element as HTMLElement).innerText : null,
      fingerprint: fingerprintOf(element),
    };
    originals.set(element, original);
  }
  return original;
}

/**
 * Puts an element back as the page made it, then lays an element's edits on it. Styles go in as `!important` so the
 * page's own style sheets can't override what was chosen.
 */
function applyTo(element: Element, edit: ElementEdit | null): void {
  const original = rememberOriginal(element);
  const html = element as HTMLElement;
  if (original.style === null) {
    element.removeAttribute('style');
  } else {
    element.setAttribute('style', original.style);
  }
  const text = edit?.text ?? original.text;
  if (text !== null && canEditText(element) && html.innerText !== text) {
    // Text, never markup: what was typed can't become the page's HTML.
    html.innerText = text;
  }
  if (!edit) {
    return;
  }
  for (const [property, value] of Object.entries(edit.styles)) {
    html.style.setProperty(property, value, 'important');
  }
  if (edit.hidden) {
    html.style.setProperty('display', 'none', 'important');
  }
}

/** Whether an edit changes nothing (and so needn't be kept). */
function isEmpty(edit: ElementEdit): boolean {
  return !edit.hidden && edit.text === null && Object.keys(edit.styles).length === 0;
}

/** Sets an element's edits (or none), on the page and in main's store. */
function store(key: string, element: Element, edit: ElementEdit | null, report: boolean): void {
  applyTo(element, edit);
  elementsByKey.set(key, element);
  if (edit && !isEmpty(edit)) {
    edits.set(key, edit);
    if (report) {
      ipcRenderer.send(ElementEditReport, edit);
    }
  } else {
    edits.delete(key);
    if (report) {
      ipcRenderer.send(ElementEditReport, { key, removed: true });
    }
  }
  for (const listener of listeners) {
    listener();
  }
}

/**
 * Changes an element's edits as one step of the undo history.
 * @param element The element.
 * @param change Makes its new edits from its current ones.
 */
function commit(element: Element, change: (edit: ElementEdit) => ElementEdit): void {
  if (isOwnElement(element)) {
    return;
  }
  const key = keyOfElement(element) ?? keyFor(element);
  const before = edits.get(key) ?? null;
  const original = rememberOriginal(element);
  const base: ElementEdit = before ?? {
    key,
    tag: element.tagName.toLowerCase(),
    fingerprint: original.fingerprint,
    hidden: false,
    styles: {},
    text: null,
  };
  const after = change(base);
  if (JSON.stringify(after) === JSON.stringify(base)) {
    return;
  }
  store(key, element, isEmpty(after) ? null : after, true);
  undoStack.push({ key, before, after: isEmpty(after) ? null : after });
  redoStack = [];
}

/** Hides an element (the toolbar's Delete). */
export function hideElement(element: Element): void {
  commit(element, (edit) => ({ ...edit, hidden: true }));
}

/**
 * Sets one style property, or with `null` takes the edit off it (the page's own value shows again).
 * @param element The element.
 * @param property The CSS property, as CSS spells it.
 * @param value Its new value.
 */
export function setStyle(element: Element, property: string, value: string | null): void {
  commit(element, (edit) => {
    const styles = { ...edit.styles };
    if (value === null || value.trim() === '') {
      delete styles[property];
    } else {
      styles[property] = value.trim();
    }
    return { ...edit, styles };
  });
}

/** Sets several style properties at once, as one step (the spacing box's four sides). */
export function setStyles(element: Element, changes: Readonly<Record<string, string | null>>): void {
  commit(element, (edit) => {
    const styles = { ...edit.styles };
    for (const [property, value] of Object.entries(changes)) {
      if (value === null || value.trim() === '') {
        delete styles[property];
      } else {
        styles[property] = value.trim();
      }
    }
    return { ...edit, styles };
  });
}

/** Sets an element's text; the page's own text again if it's what the page had. */
export function setText(element: Element, text: string): void {
  const original = rememberOriginal(element);
  commit(element, (edit) => ({ ...edit, text: text === original.text ? null : text }));
}

/** Takes every edit off an element (the style panel's Reset). */
export function resetElement(element: Element): void {
  commit(element, (edit) => ({ ...edit, hidden: false, styles: {}, text: null }));
}

/**
 * Shows a style on an element while it's being chosen (dragging a slider, typing a size), without keeping it. The next
 * commit, or `refreshElement`, replaces it.
 */
export function previewStyle(element: Element, property: string, value: string): void {
  rememberOriginal(element);
  (element as HTMLElement).style.setProperty(property, value, 'important');
}

/** Lays an element's kept edits on it again, dropping any preview. */
export function refreshElement(element: Element): void {
  applyTo(element, editOf(element));
}

/** Calls `listener` after every change to any element's edits. */
export function onEditsChanged(listener: () => void): void {
  listeners.add(listener);
}

/** Steps back (or forward) through the history, applying one side of a step. */
function step(from: HistoryStep[], to: HistoryStep[], side: 'before' | 'after'): void {
  const entry = from.pop();
  if (!entry) {
    return;
  }
  const element = elementsByKey.get(entry.key) ?? resolveKey(entry.key);
  if (!element) {
    return;
  }
  store(entry.key, element, entry[side], true);
  to.push(entry);
}

/** Finds a restored edit's element, if the page has made it, and checks it's the same one. */
function findElementFor(edit: ElementEdit): Element | null {
  const element = resolveKey(edit.key);
  if (!element || element.tagName.toLowerCase() !== edit.tag) {
    return null;
  }
  return fingerprintOf(element) === edit.fingerprint ? element : null;
}

/** Applies every pending edit whose element the page now has; stops looking once none are left or time is up. */
function applyPending(): void {
  pending = pending.filter((edit) => {
    const element = findElementFor(edit);
    if (!element) {
      return true;
    }
    store(edit.key, element, edit, false);
    return false;
  });
  if (pending.length === 0) {
    stopWatching();
  }
}

function stopWatching(): void {
  pendingObserver?.disconnect();
  pendingObserver = null;
  if (pendingTimer !== null) {
    clearTimeout(pendingTimer);
    pendingTimer = null;
  }
}

/** Looks for pending edits' elements as the page changes, at most once a frame. */
function watchForPending(): void {
  if (pendingObserver || pending.length === 0) {
    return;
  }
  let scheduled = false;
  pendingObserver = new MutationObserver(() => {
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        applyPending();
      });
    }
  });
  pendingObserver.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  pendingTimer = window.setTimeout(() => {
    // Whatever is still missing isn't on this version of the page: left saved, but not put anywhere.
    pending = [];
    stopWatching();
  }, RESTORE_WINDOW_MS);
}

ipcRenderer.on(ElementEditRestore, (_event, payload: { edits: ElementEdit[] }) => {
  pending = payload.edits;
  applyPending();
  watchForPending();
});

ipcRenderer.on(ElementEditMirror, (_event, payload: ElementEdit | { key: string; removed: true }) => {
  const element = elementsByKey.get(payload.key) ?? resolveKey(payload.key);
  if (element) {
    store(payload.key, element, 'removed' in payload ? null : payload, false);
  }
});

ipcRenderer.on(ElementEditClear, () => {
  for (const [key, element] of elementsByKey) {
    store(key, element, null, false);
  }
  pending = [];
  stopWatching();
  undoStack = [];
  redoStack = [];
});

ipcRenderer.on(ElementEditUndo, () => step(undoStack, redoStack, 'before'));
ipcRenderer.on(ElementEditRedo, () => step(redoStack, undoStack, 'after'));
