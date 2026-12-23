// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-12

/** The list's gap from its button, its widest it starts at, and its tallest before it scrolls. */
const LIST_GAP = 4;
const LIST_MIN_WIDTH = 140;
const LIST_MAX_HEIGHT = 260;

/**
 * The dropdown's look: the app's own dropdown menus' (`export-menu.css`), in their light and dark colours (the
 * `--menu-*` variables, set on the overlay's host from the app's `colors.css` values). A page can't use the app's
 * style sheets, so they're copied here; keep in step by hand.
 */
export const DROPDOWN_CSS =
  // Under `.panel`, so these win over the panel's own button look.
  '.panel .dropdown { display: flex; align-items: center; justify-content: space-between; gap: 4px; width: 100%; ' +
  'height: 22px; box-sizing: border-box; padding: 0 4px 0 6px; text-align: left; background: var(--panel-field); ' +
  'border: 1px solid var(--panel-line); border-radius: 5px; cursor: pointer; } ' +
  '.panel .dropdown:hover { border-color: var(--menu-border); background: var(--panel-field); } ' +
  '.panel .dropdown[aria-expanded="true"], .panel .dropdown:focus-visible { ' +
  'outline: 1.5px solid var(--panel-accent); outline-offset: -1px; } ' +
  '.dropdown__value { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } ' +
  '.dropdown__chevron { flex: none; opacity: 0.7; } ' +
  `.panel .menu { position: fixed; z-index: 1; box-sizing: border-box; display: flex; flex-direction: column; ` +
  `min-width: ${LIST_MIN_WIDTH}px; max-height: ${LIST_MAX_HEIGHT}px; overflow-y: auto; padding: 4px; ` +
  'background: var(--menu-bg); border: 1px solid var(--menu-border); border-radius: 6px; ' +
  'box-shadow: 0 8px 24px rgba(0,0,0,0.28); font: 12px -apple-system, "Segoe UI", Roboto, sans-serif; ' +
  'animation: menu-fade-in 150ms ease-out both; pointer-events: auto; cursor: default; } ' +
  '.panel .menu__item { flex: 0 0 32px; display: flex; align-items: center; gap: 8px; padding: 0 8px; ' +
  'text-align: left; background: transparent; border: none; border-radius: 6px; color: var(--menu-text); ' +
  'font: inherit; cursor: pointer; } ' +
  '.panel .menu__item:hover, .panel .menu__item:focus-visible { background: var(--menu-hover); outline: none; } ' +
  // The current choice: a tick before it, in the accent.
  '.menu__tick { width: 12px; flex: none; color: var(--panel-accent); visibility: hidden; } ' +
  '.menu__item[aria-selected="true"] .menu__tick { visibility: visible; } ' +
  '@keyframes menu-fade-in { from { opacity: 0; } } ' +
  '@media (prefers-reduced-motion: reduce) { .panel .menu { animation: none; } }';

/**
 * Calls `onOutside` on any press outside a popup (its own elements, and the button that opened it). Watched from the
 * overlay's shadow root as well as the window: the overlay's root is closed, so a listener on the window sees a press
 * inside it as a press on the overlay's host, with nothing to tell the popup from the rest of the panel.
 * @param inside An element of the overlay (the popup's button), to find its shadow root by.
 * @param isInside Whether a press, by its path as seen from inside the shadow root, was on the popup.
 * @param onOutside Called for a press anywhere else.
 * @returns A function that stops watching.
 */
export function watchOutsidePress(
  inside: Element,
  isInside: (path: readonly EventTarget[]) => boolean,
  onOutside: () => void,
): () => void {
  const shadow = inside.getRootNode();
  const host = shadow instanceof ShadowRoot ? shadow.host : null;
  const onPress = (event: Event): void => {
    const path = event.composedPath();
    // A press inside the overlay is judged by the shadow root's own listener, which can see where it landed.
    if (event.currentTarget === window && host && path.includes(host)) {
      return;
    }
    if (!isInside(path)) {
      onOutside();
    }
  };
  // Capturing, so a press anywhere else closes the popup before it does anything else.
  window.addEventListener('pointerdown', onPress, true);
  shadow.addEventListener('pointerdown', onPress, true);
  return () => {
    window.removeEventListener('pointerdown', onPress, true);
    shadow.removeEventListener('pointerdown', onPress, true);
  };
}

/** A small down-pointing chevron, drawn in the button's own colour. */
function chevron(): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('width', '10');
  svg.setAttribute('height', '10');
  svg.setAttribute('class', 'dropdown__chevron');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M2.5 4.5 6 8l3.5-3.5');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.6');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.appendChild(path);
  return svg;
}

/**
 * A dropdown for the style panel, in place of a native `<select>`, whose list the system draws and no page can style:
 * a button showing the current value, opening a list drawn as the app's own dropdown menus are.
 */
export class PanelDropdown {
  /** The button that shows the value and opens the list. */
  public readonly button: HTMLButtonElement;
  private readonly valueText: HTMLSpanElement;
  private options: readonly string[] = [];
  private value = '';
  private list: HTMLElement | null = null;
  /** Stops watching for a press outside the open list. */
  private stopWatching: (() => void) | null = null;

  /**
   * @param label What the dropdown sets, for its accessible name.
   * @param host Where the open list is put: the panel, so it's drawn over it.
   * @param onPick Called with the value picked from the list.
   */
  public constructor(
    label: string,
    private readonly host: HTMLElement,
    private readonly onPick: (value: string) => void,
  ) {
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'dropdown';
    this.button.setAttribute('aria-label', label);
    this.button.setAttribute('aria-haspopup', 'listbox');
    this.button.setAttribute('aria-expanded', 'false');
    this.valueText = document.createElement('span');
    this.valueText.className = 'dropdown__value';
    this.button.append(this.valueText, chevron());
    this.button.addEventListener('click', () => (this.list ? this.close() : this.open()));
    this.button.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        this.open();
      }
    });
  }

  /** Whether the list is showing. */
  public get isOpen(): boolean {
    return this.list !== null;
  }

  /**
   * Sets what the list offers and which is shown. A value it doesn't offer (`table-cell`, `350`) is still shown, as
   * its first choice.
   */
  public set(options: readonly string[], value: string): void {
    this.options = options.includes(value) || value === '' ? options : [value, ...options];
    this.value = value;
    this.valueText.textContent = value;
    this.button.dataset.value = value;
  }

  /** Opens the list under the button (above it, without room below), the current choice focused. */
  public open(): void {
    if (this.list) {
      return;
    }
    const list = document.createElement('div');
    list.className = 'menu';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', this.button.getAttribute('aria-label') ?? '');
    for (const option of this.options) {
      list.appendChild(this.buildItem(option));
    }
    this.list = list;
    this.host.appendChild(list);
    this.button.setAttribute('aria-expanded', 'true');

    const rect = this.button.getBoundingClientRect();
    const height = Math.min(list.scrollHeight, LIST_MAX_HEIGHT);
    const below = rect.bottom + LIST_GAP;
    const top = below + height <= window.innerHeight - 8 ? below : Math.max(8, rect.top - LIST_GAP - height);
    const width = Math.max(rect.width, LIST_MIN_WIDTH);
    list.style.top = `${top}px`;
    list.style.left = `${Math.min(rect.left, window.innerWidth - width - 8)}px`;
    list.style.width = `${width}px`;
    const current = list.querySelector<HTMLElement>('[aria-selected="true"]');
    current?.scrollIntoView({ block: 'nearest' });
    current?.focus();
    this.stopWatching = watchOutsidePress(
      this.button,
      (path) => path.includes(list) || path.includes(this.button),
      () => this.close(),
    );
  }

  /** Closes the list, if it's open. */
  public close(): void {
    if (!this.list) {
      return;
    }
    this.list.remove();
    this.list = null;
    this.button.setAttribute('aria-expanded', 'false');
    this.stopWatching?.();
    this.stopWatching = null;
  }

  private buildItem(option: string): HTMLButtonElement {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'menu__item';
    item.setAttribute('role', 'option');
    item.setAttribute('aria-selected', String(option === this.value));
    const tick = document.createElement('span');
    tick.className = 'menu__tick';
    tick.textContent = '✓';
    tick.setAttribute('aria-hidden', 'true');
    item.append(tick, option);
    item.addEventListener('click', () => {
      this.close();
      this.button.focus();
      this.onPick(option);
    });
    item.addEventListener('keydown', (event) => this.onItemKey(event, item));
    return item;
  }

  /** Up and Down move through the list, Enter (the button's own) picks, Escape closes it. */
  private onItemKey(event: KeyboardEvent, item: HTMLButtonElement): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = event.key === 'ArrowDown' ? item.nextElementSibling : item.previousElementSibling;
      (next as HTMLElement | null)?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close();
      this.button.focus();
    }
  }
}
