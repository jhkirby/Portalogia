// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-12

import { ipcRenderer } from 'electron';
import { registerUiShadowRoot, toolInk } from './tabHighlighter';
import { canEditText, hideElement, isOwnElement, onEditsChanged, rememberOriginal, setText } from './tabElementEdits';
import { ElementStylePanel, STYLE_PANEL_CSS } from './tabElementStylePanel';

// Hardcoded rather than imported from `@shared/ipc-contract`: this module is folded into `tabZoom.ts`'s sandboxed
// preload bundle, which can't share a chunk with another entry. `TabManager` sends it. Keep in sync by hand.
const ElementSelectorState = 'element-selector:state';

/**
 * The host of the boxes, toolbar and panel drawn over the page. Its `data-hovered` and `data-picked` name what's
 * hovered and picked, and `data-panel` and `data-editing` say whether the style panel is open and text is being
 * edited, as they can be read from outside its closed shadow root.
 */
const ROOT_ID = 'portalogia-element-selector';
/** Marks the element whose text is being edited, so the page-wide "no selecting" rule leaves it alone. */
const EDITING_ATTRIBUTE = 'data-portalogia-editing';
/** How much of the accent the hover box's shade mixes with white, and the picked box's with black. */
const HOVER_LIGHTEN = 0.35;
const PICKED_DARKEN = 0.2;
/** The toolbar's height and its gap from the picked element. */
const TOOLBAR_HEIGHT = 30;
const TOOLBAR_GAP = 6;

interface RgbColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

let active = false;
let accent: RgbColor = { r: 59, g: 130, b: 246 };
/** The element under the pointer, lit while the tool is on. */
let hovered: Element | null = null;
/** The one element picked; another pick replaces it. */
let picked: Element | null = null;
/** The picked element while its text is being edited in place: its text before, and its own `contenteditable`. */
let editing: { readonly element: HTMLElement; readonly before: string; readonly editable: string | null } | null = null;
let frame: number | null = null;

let root: HTMLElement | null = null;
let hoverBox: HTMLElement | null = null;
let hoverLabel: HTMLElement | null = null;
let pickedBox: HTMLElement | null = null;
let toolbar: HTMLElement | null = null;
let toolbarName: HTMLElement | null = null;
let editTextButton: HTMLButtonElement | null = null;
let styleButton: HTMLButtonElement | null = null;
let panel: ElementStylePanel | null = null;
let cursorStyle: HTMLStyleElement | null = null;

/** `rgba()` of a colour mixed toward another by `amount` (0 to 1). */
function mix(color: RgbColor, toward: RgbColor, amount: number, alpha = 1): string {
  const channel = (from: number, to: number): number => Math.round(from + (to - from) * amount);
  return `rgba(${channel(color.r, toward.r)}, ${channel(color.g, toward.g)}, ${channel(color.b, toward.b)}, ${alpha})`;
}

const WHITE: RgbColor = { r: 255, g: 255, b: 255 };
const BLACK: RgbColor = { r: 0, g: 0, b: 0 };

/** The two shades of the accent: a lighter one for hovering, a deeper one for the pick. */
function shades(): { hover: (alpha?: number) => string; picked: (alpha?: number) => string } {
  return {
    hover: (alpha = 1) => mix(accent, WHITE, HOVER_LIGHTEN, alpha),
    picked: (alpha = 1) => mix(accent, BLACK, PICKED_DARKEN, alpha),
  };
}

/** `#rrggbb`, percent-encoded for a data-URI SVG. */
function hex(color: RgbColor): string {
  const channel = (n: number): string => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `%23${channel(color.r)}${channel(color.g)}${channel(color.b)}`;
}

/**
 * The picking pointer: a reticle in the accent, outlined in the tool ink so it shows on any page. Its hot spot is the
 * centre. Single-quoted `url(...)`: see `tabHighlighter.ts` for why.
 */
function cursorCss(): string {
  const ink = toolInk();
  const fill = hex(accent);
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">' +
    `<rect x="4.5" y="4.5" width="15" height="15" rx="2" fill="none" stroke="${ink}" stroke-width="3.2" stroke-dasharray="3 2.4"/>` +
    `<rect x="4.5" y="4.5" width="15" height="15" rx="2" fill="none" stroke="${fill}" stroke-width="1.6" stroke-dasharray="3 2.4"/>` +
    `<path d="M12 1v6M12 17v6M1 12h6M17 12h6" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>` +
    `<path d="M12 1v6M12 17v6M1 12h6M17 12h6" stroke="${fill}" stroke-width="1.4" stroke-linecap="round"/>` +
    `<circle cx="12" cy="12" r="1.8" fill="${fill}" stroke="${ink}" stroke-width="1"/>` +
    '</svg>';
  return `url('data:image/svg+xml,${svg}') 12 12, crosshair`;
}

/** Draws one of the toolbar's 14px icons, in the button's own colour. */
function icon(path: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('aria-hidden', 'true');
  const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  shape.setAttribute('d', path);
  for (const [name, value] of Object.entries({
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.8',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  })) {
    shape.setAttribute(name, value);
  }
  svg.appendChild(shape);
  return svg;
}

/** The toolbar's icons: a pencil, a brush and a bin. */
const ICON_PATHS = {
  text: 'M4 20h4L19 9l-4-4L4 16v4Z M13.5 6.5l4 4',
  style: 'M18 3a3 3 0 0 1 3 3c0 3-6 9-8 10l-3-3c1-2 7-8 8-10Z M9 14l3 3c0 2.5-2 4-5 4H3c1.5-1 2-2 2-4a3 3 0 0 1 4-3Z',
  delete: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
};

/** The overlay's look. The panel's colours follow the app's light or dark theme; the boxes take the accent's shades. */
const STYLE_TEXT =
  ':host { --panel-bg: #fbfbfc; --panel-fg: #1d1d1f; --panel-line: rgba(0,0,0,0.14); --panel-hover: rgba(0,0,0,0.06); ' +
  '--panel-field: #ffffff; ' +
  // The app's dropdown menus' colours (`colors.css`: panel background and border, active tab text, button hover).
  '--menu-bg: #ffffff; --menu-border: #d7d9db; --menu-text: #1a1a1a; --menu-hover: #e4e6e7; } ' +
  '@media (prefers-color-scheme: dark) { :host { --panel-bg: #232326; --panel-fg: #f2f2f2; ' +
  '--panel-line: rgba(255,255,255,0.16); --panel-hover: rgba(255,255,255,0.08); --panel-field: #2d2d31; ' +
  '--menu-bg: #2d2e31; --menu-border: #5f6368; --menu-text: #e8eaed; --menu-hover: #3c4043; } } ' +
  '.box { position: fixed; box-sizing: border-box; pointer-events: none; display: none; border-radius: 3px; } ' +
  '.box--hover { border: 1.5px dashed; } ' +
  '.box--picked { border: 2.5px solid; } ' +
  '.label { position: absolute; left: -2px; bottom: 100%; margin-bottom: 3px; padding: 1px 6px; border-radius: 4px; ' +
  'font: 600 11px/16px system-ui, sans-serif; white-space: nowrap; max-width: 360px; overflow: hidden; ' +
  'text-overflow: ellipsis; } ' +
  // A box at the top of the page has no room above it: its label goes inside instead.
  '.label--inside { bottom: auto; top: 2px; left: 2px; margin: 0; } ' +
  `.toolbar { position: fixed; display: none; align-items: center; gap: 2px; height: ${TOOLBAR_HEIGHT}px; ` +
  'box-sizing: border-box; padding: 3px; border-radius: 8px; pointer-events: auto; cursor: default; ' +
  'user-select: none; font: 600 12px/1 system-ui, sans-serif; color: #fff; ' +
  'box-shadow: 0 4px 14px rgba(0,0,0,0.3); white-space: nowrap; } ' +
  '.toolbar--open { display: flex; } ' +
  '.toolbar__name { padding: 0 8px 0 6px; max-width: 220px; overflow: hidden; text-overflow: ellipsis; opacity: 0.9; } ' +
  '.toolbar button { display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 8px; ' +
  'border: none; border-radius: 6px; background: rgba(255,255,255,0.14); color: inherit; font: inherit; ' +
  'cursor: pointer; } ' +
  '.toolbar button:hover { background: rgba(255,255,255,0.28); } ' +
  '.toolbar button[aria-pressed="true"] { background: rgba(255,255,255,0.36); } ' +
  '.toolbar button:disabled { opacity: 0.45; cursor: default; background: rgba(255,255,255,0.08); } ' +
  STYLE_PANEL_CSS;

/** Builds the overlay once; it stays in the page (hidden) after the tool is turned off. */
function ensureRoot(): void {
  if (!root) {
    root = document.createElement('div');
    root.id = ROOT_ID;
    Object.assign(root.style, {
      position: 'fixed',
      top: '0',
      left: '0',
      width: '0',
      height: '0',
      pointerEvents: 'none',
      zIndex: '2147483647',
    });
    const shadow = root.attachShadow({ mode: 'closed' });
    // Typing in the panel counts as typing (`tabEditableFocus.ts`), so main leaves the keyboard with the page.
    registerUiShadowRoot(root, shadow);
    const style = document.createElement('style');
    style.textContent = STYLE_TEXT;
    shadow.appendChild(style);

    hoverBox = document.createElement('div');
    hoverBox.className = 'box box--hover';
    hoverLabel = document.createElement('div');
    hoverLabel.className = 'label';
    hoverBox.appendChild(hoverLabel);
    pickedBox = document.createElement('div');
    pickedBox.className = 'box box--picked';
    panel = new ElementStylePanel(() => setPanelOpen(false));
    shadow.append(hoverBox, pickedBox, buildToolbar(), panel.root);
    onEditsChanged(() => {
      panel?.refresh();
      updateToolbar();
    });
  }
  if (!root.isConnected) {
    document.documentElement.appendChild(root);
  }
}

/** One of the toolbar's buttons. */
function toolbarButton(path: string, text: string, label: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.append(icon(path), text);
  button.title = label;
  button.setAttribute('aria-label', label);
  button.addEventListener('click', onClick);
  return button;
}

/** The toolbar over the picked element: its name, then Edit Text, Style and Delete. */
function buildToolbar(): HTMLElement {
  toolbar = document.createElement('div');
  toolbar.className = 'toolbar';
  toolbar.setAttribute('role', 'toolbar');
  toolbar.setAttribute('aria-label', 'Picked element');
  toolbarName = document.createElement('span');
  toolbarName.className = 'toolbar__name';
  editTextButton = toolbarButton(ICON_PATHS.text, 'Edit Text', 'Edit the element’s text', startEditingText);
  editTextButton.setAttribute('aria-pressed', 'false');
  styleButton = toolbarButton(ICON_PATHS.style, 'Style', 'Change the element’s styles', () => setPanelOpen(!panel?.isOpen));
  styleButton.setAttribute('aria-pressed', 'false');
  const deleteButton = toolbarButton(ICON_PATHS.delete, 'Delete', 'Delete the element', deletePicked);
  toolbar.append(toolbarName, editTextButton, styleButton, deleteButton);
  return toolbar;
}

/** Brings the toolbar's buttons in line with the picked element: Edit Text only for an element of plain text. */
function updateToolbar(): void {
  if (!picked || !editTextButton) {
    return;
  }
  const editable = canEditText(picked);
  editTextButton.disabled = !editable;
  editTextButton.title = editable
    ? 'Edit the element’s text'
    : 'Only an element holding just text can be edited: pick the text itself';
}

/** An element's name: its tag, id and first class. */
function nameOf(element: Element): string {
  let name = element.tagName.toLowerCase();
  if (element.id) {
    name += `#${element.id}`;
  }
  const firstClass = element.classList[0];
  if (firstClass) {
    name += `.${firstClass}`;
  }
  return name;
}

/** An element's name and size, as its label shows it. */
function describe(element: Element, rect: DOMRect): string {
  return `${nameOf(element)}  ${Math.round(rect.width)} × ${Math.round(rect.height)}`;
}

/** Shows or hides the style panel for the picked element. */
function setPanelOpen(open: boolean): void {
  if (!panel || !root) {
    return;
  }
  if (open && picked) {
    panel.open(picked, nameOf(picked));
    root.dataset.panel = 'true';
  } else {
    panel.close();
    delete root.dataset.panel;
  }
  styleButton?.setAttribute('aria-pressed', String(panel.isOpen));
}

/** Lays the hover box over an element (or hides it), with its label. */
function placeHover(element: Element | null): void {
  if (!hoverBox || !hoverLabel) {
    return;
  }
  if (!element || !element.isConnected) {
    hoverBox.style.display = 'none';
    return;
  }
  const rect = element.getBoundingClientRect();
  const shade = shades().hover;
  Object.assign(hoverBox.style, {
    display: 'block',
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${Math.max(rect.width, 1)}px`,
    height: `${Math.max(rect.height, 1)}px`,
    borderColor: shade(),
    background: shade(0.12),
  });
  hoverLabel.textContent = describe(element, rect);
  hoverLabel.style.background = shade();
  // Dark text reads on the lighter shade.
  hoverLabel.style.color = '#111';
  hoverLabel.classList.toggle('label--inside', rect.top < 22);
}

/** Where the toolbar goes: above the element; below it with no room above; inside its top when it fills the window. */
function toolbarTop(rect: DOMRect): number {
  const above = rect.top - TOOLBAR_HEIGHT - TOOLBAR_GAP;
  if (above >= 4) {
    return above;
  }
  const below = rect.bottom + TOOLBAR_GAP;
  return below + TOOLBAR_HEIGHT <= window.innerHeight - 4 ? below : Math.max(4, rect.top + 4);
}

/** Lays the picked box, its toolbar and (if open) the style panel over the picked element. */
function placePicked(): void {
  if (!pickedBox || !toolbar || !toolbarName) {
    return;
  }
  if (!picked || !picked.isConnected) {
    pickedBox.style.display = 'none';
    toolbar.classList.remove('toolbar--open');
    return;
  }
  const rect = picked.getBoundingClientRect();
  const shade = shades().picked;
  Object.assign(pickedBox.style, {
    display: 'block',
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${Math.max(rect.width, 1)}px`,
    height: `${Math.max(rect.height, 1)}px`,
    borderColor: shade(),
    background: shade(0.22),
    // A white ring and a glow lift the pick off whatever it sits on.
    boxShadow: `0 0 0 1px rgba(255, 255, 255, 0.7), 0 0 10px ${shade(0.55)}`,
  });
  toolbarName.textContent = describe(picked, rect);
  toolbar.style.background = shade();
  toolbar.classList.add('toolbar--open');
  const top = toolbarTop(rect);
  toolbar.style.top = `${top}px`;
  toolbar.style.left = `${Math.min(Math.max(4, rect.left), Math.max(4, window.innerWidth - toolbar.offsetWidth - 4))}px`;
  if (panel?.isOpen) {
    panel.place(rect, top);
  }
}

/** Redraws the boxes, toolbar and panel: every frame while on, as the page scrolls, resizes and animates under them. */
function draw(): void {
  frame = null;
  if (!active) {
    return;
  }
  if (picked && !picked.isConnected) {
    setPicked(null);
  }
  // The pick's own box says it all: no hover box doubled over it.
  placeHover(hovered === picked ? null : hovered);
  placePicked();
  frame = requestAnimationFrame(draw);
}

/** Picks an element (or none), noting it on the overlay's host. A new pick keeps the panel open, now for it. */
function setPicked(element: Element | null): void {
  if (editing && editing.element !== element) {
    finishEditingText(true);
  }
  picked = element;
  if (!root) {
    return;
  }
  if (element) {
    root.dataset.picked = describe(element, element.getBoundingClientRect());
    updateToolbar();
    if (panel?.isOpen) {
      setPanelOpen(true);
    }
  } else {
    delete root.dataset.picked;
    setPanelOpen(false);
  }
}

/** The toolbar's Delete: the element goes (hidden, so Ctrl+Z or Revert brings it back), and so does the pick. */
function deletePicked(): void {
  const element = picked;
  if (!element) {
    return;
  }
  finishEditingText(false);
  setPicked(null);
  hovered = null;
  hideElement(element);
}

/** The toolbar's Edit Text: the element's text becomes editable where it is, all of it selected. */
function startEditingText(): void {
  if (!picked || !canEditText(picked) || editing) {
    return;
  }
  const element = picked as HTMLElement;
  // Before any typing: the text the page gave it is what an undo or Revert puts back.
  rememberOriginal(element);
  editing = { element, before: element.innerText, editable: element.getAttribute('contenteditable') };
  element.setAttribute(EDITING_ATTRIBUTE, '');
  // Plain text only: whatever is pasted or typed stays text, never markup.
  element.contentEditable = 'plaintext-only';
  element.focus();
  const range = document.createRange();
  range.selectNodeContents(element);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  element.addEventListener('keydown', onEditingKey);
  element.addEventListener('blur', onEditingBlur);
  if (root) {
    root.dataset.editing = 'true';
  }
  editTextButton?.setAttribute('aria-pressed', 'true');
}

/** Enter keeps the text (Shift+Enter is a new line); Escape puts it back. */
function onEditingKey(event: KeyboardEvent): void {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    finishEditingText(true);
  } else if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    finishEditingText(false);
  }
}

function onEditingBlur(): void {
  finishEditingText(true);
}

/**
 * Ends editing an element's text, if it's being edited.
 * @param keep Whether to keep what was typed (one undo step) or put the text back.
 */
function finishEditingText(keep: boolean): void {
  const current = editing;
  if (!current) {
    return;
  }
  editing = null;
  const { element } = current;
  element.removeEventListener('keydown', onEditingKey);
  element.removeEventListener('blur', onEditingBlur);
  element.removeAttribute(EDITING_ATTRIBUTE);
  if (current.editable === null) {
    element.removeAttribute('contenteditable');
  } else {
    element.setAttribute('contenteditable', current.editable);
  }
  const typed = element.innerText;
  window.getSelection()?.removeAllRanges();
  if (keep && typed !== current.before) {
    setText(element, typed);
  } else {
    element.innerText = current.before;
  }
  if (root) {
    delete root.dataset.editing;
  }
  editTextButton?.setAttribute('aria-pressed', 'false');
  if (document.activeElement === element) {
    element.blur();
  }
}

/** The page's element at a point, or `null` over nothing, or over one of the app's own overlays. */
function elementAt(x: number, y: number): Element | null {
  const element = document.elementFromPoint(x, y);
  return element && !isOwnElement(element) ? element : null;
}

/** Whether an event is the overlay's own (its toolbar or panel), or a press in the text being edited: both go through. */
function isPassThrough(event: Event): boolean {
  const path = event.composedPath();
  return (root !== null && path.includes(root)) || (editing !== null && path.includes(editing.element));
}

function onPointerMove(event: PointerEvent): void {
  if (!active) {
    return;
  }
  hovered = isPassThrough(event) ? null : elementAt(event.clientX, event.clientY);
  if (root) {
    if (hovered) {
      root.dataset.hovered = describe(hovered, hovered.getBoundingClientRect());
    } else {
      delete root.dataset.hovered;
    }
  }
}

/** A left press picks the element under it (or lets go of it, if it's the one already picked). */
function onPointerDown(event: PointerEvent): void {
  if (!active || event.button !== 0 || isPassThrough(event)) {
    return;
  }
  // The page never sees the press: a link mustn't follow and a button mustn't fire while picking.
  event.preventDefault();
  event.stopImmediatePropagation();
  const element = elementAt(event.clientX, event.clientY);
  if (!element) {
    return;
  }
  hovered = element;
  setPicked(element === picked ? null : element);
}

/** The rest of a left press (its release and the click it makes) is swallowed too. */
function swallowPrimary(event: MouseEvent): void {
  if (active && event.button === 0 && !isPassThrough(event)) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}

function onLeave(): void {
  hovered = null;
  if (root) {
    delete root.dataset.hovered;
  }
}

/**
 * Turns picking on or off. Off keeps any text being edited, closes the panel and lets go of the pick.
 * @param on Whether the tool is on.
 * @param color The accent, which both shades come from.
 */
function setActive(on: boolean, color: RgbColor): void {
  accent = color;
  // Every fresh page is told the tool is off: nothing to undo where it was never on, so the page is left untouched.
  if (!on && !active) {
    return;
  }
  active = on;
  ensureRoot();
  if (!cursorStyle) {
    cursorStyle = document.createElement('style');
    cursorStyle.setAttribute('data-portalogia', 'element-selector-cursor');
  }
  if (on) {
    root!.dataset.active = 'true';
    // The panel marks what's edited, and what's chosen, in the accent itself.
    root!.style.setProperty('--panel-accent', `rgb(${color.r}, ${color.g}, ${color.b})`);
    cursorStyle.textContent =
      `html, html * { cursor: ${cursorCss()} !important; user-select: none !important; } ` +
      `[${EDITING_ATTRIBUTE}], [${EDITING_ATTRIBUTE}] * { cursor: text !important; user-select: text !important; }`;
    if (!cursorStyle.isConnected) {
      (document.head ?? document.documentElement).appendChild(cursorStyle);
    }
    if (frame === null) {
      frame = requestAnimationFrame(draw);
    }
    return;
  }
  finishEditingText(true);
  delete root!.dataset.active;
  cursorStyle.remove();
  onLeave();
  setPicked(null);
  hoverBox!.style.display = 'none';
  placePicked();
  if (frame !== null) {
    cancelAnimationFrame(frame);
    frame = null;
  }
}

// Capturing on the window, so the page's own handlers never see a press meant for picking.
window.addEventListener('pointermove', onPointerMove, true);
window.addEventListener('pointerdown', onPointerDown, true);
for (const type of ['mousedown', 'mouseup', 'pointerup', 'click', 'dblclick'] as const) {
  window.addEventListener(type, swallowPrimary as EventListener, true);
}
// The pointer leaving the page: a `mouseout` to nowhere (the document may not exist yet to listen on).
window.addEventListener('mouseout', (event) => {
  if (event.relatedTarget === null) {
    onLeave();
  }
});

ipcRenderer.on(ElementSelectorState, (_event, payload: { active: boolean; color: RgbColor }) => {
  setActive(payload.active, payload.color);
});
