// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-12

import { editOf, previewStyle, refreshElement, resetElement, setStyle } from './tabElementEdits';
import { DROPDOWN_CSS, PanelDropdown } from './tabElementDropdown';
import { COLOR_PICKER_CSS, PanelColorPicker } from './tabElementColorPicker';

/** How a property is edited. */
type Control =
  | { readonly kind: 'select'; readonly options: readonly string[] }
  | { readonly kind: 'length' }
  | { readonly kind: 'color' }
  | { readonly kind: 'range'; readonly min: number; readonly max: number; readonly step: number }
  | { readonly kind: 'text' };

interface Property {
  readonly name: string;
  readonly label: string;
  readonly control: Control;
}

interface Section {
  readonly title: string;
  /** The spacing section draws its own box diagram instead of rows. */
  readonly spacing?: boolean;
  readonly properties: readonly Property[];
}

const LENGTH: Control = { kind: 'length' };
const COLOR: Control = { kind: 'color' };
const TEXT: Control = { kind: 'text' };
const select = (...options: string[]): Control => ({ kind: 'select', options });

/** The panel's sections, in order, and what each one edits. */
const SECTIONS: readonly Section[] = [
  {
    title: 'Typography',
    properties: [
      { name: 'font-family', label: 'Font', control: TEXT },
      { name: 'font-size', label: 'Size', control: LENGTH },
      { name: 'font-weight', label: 'Weight', control: select('100', '200', '300', '400', '500', '600', '700', '800', '900') },
      { name: 'font-style', label: 'Style', control: select('normal', 'italic') },
      { name: 'line-height', label: 'Line height', control: LENGTH },
      { name: 'letter-spacing', label: 'Letter spacing', control: LENGTH },
      { name: 'color', label: 'Color', control: COLOR },
      { name: 'text-align', label: 'Align', control: select('left', 'center', 'right', 'justify', 'start', 'end') },
      { name: 'text-decoration-line', label: 'Decoration', control: select('none', 'underline', 'line-through', 'overline') },
      { name: 'text-transform', label: 'Case', control: select('none', 'uppercase', 'lowercase', 'capitalize') },
    ],
  },
  {
    title: 'Spacing',
    spacing: true,
    properties: ['margin', 'padding'].flatMap((box) =>
      ['top', 'right', 'bottom', 'left'].map((side) => ({ name: `${box}-${side}`, label: side, control: LENGTH })),
    ),
  },
  {
    title: 'Layout',
    properties: [
      { name: 'display', label: 'Display', control: select('block', 'inline', 'inline-block', 'flex', 'inline-flex', 'grid', 'none') },
      { name: 'position', label: 'Position', control: select('static', 'relative', 'absolute', 'fixed', 'sticky') },
      { name: 'width', label: 'Width', control: LENGTH },
      { name: 'height', label: 'Height', control: LENGTH },
      { name: 'max-width', label: 'Max width', control: LENGTH },
      { name: 'overflow', label: 'Overflow', control: select('visible', 'hidden', 'auto', 'scroll', 'clip') },
      { name: 'z-index', label: 'Z-index', control: TEXT },
    ],
  },
  {
    title: 'Background',
    properties: [
      { name: 'background-color', label: 'Color', control: COLOR },
      { name: 'background-image', label: 'Image', control: TEXT },
    ],
  },
  {
    title: 'Border',
    properties: [
      { name: 'border-width', label: 'Width', control: LENGTH },
      { name: 'border-style', label: 'Style', control: select('none', 'solid', 'dashed', 'dotted', 'double', 'groove', 'ridge') },
      { name: 'border-color', label: 'Color', control: COLOR },
      { name: 'border-radius', label: 'Radius', control: LENGTH },
    ],
  },
  {
    title: 'Effects',
    properties: [
      { name: 'opacity', label: 'Opacity', control: { kind: 'range', min: 0, max: 1, step: 0.01 } },
      { name: 'box-shadow', label: 'Shadow', control: TEXT },
      { name: 'transform', label: 'Transform', control: TEXT },
      { name: 'filter', label: 'Filter', control: TEXT },
    ],
  },
];

/** Which sections are open; kept as other elements are picked, so the panel stays as it was left. */
const openSections = new Set<string>(['Typography']);

/** The panel's look. Its colours come from `--panel-*` variables set for the app's light or dark theme. */
export const STYLE_PANEL_CSS =
  '.panel { position: fixed; width: 300px; display: none; flex-direction: column; pointer-events: auto; ' +
  'background: var(--panel-bg); color: var(--panel-fg); border: 1px solid var(--panel-line); border-radius: 10px; ' +
  'box-shadow: 0 12px 32px rgba(0,0,0,0.35); font: 12px/1.4 system-ui, sans-serif; cursor: default; ' +
  'user-select: none; overflow: hidden; } ' +
  '.panel--open { display: flex; } ' +
  '.panel__head { display: flex; align-items: center; gap: 6px; padding: 8px 8px 8px 12px; ' +
  'border-bottom: 1px solid var(--panel-line); } ' +
  '.panel__title { flex: 1; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } ' +
  '.panel__body { overflow-y: auto; padding: 4px 0 8px; } ' +
  '.panel button { font: inherit; color: inherit; background: transparent; border: 1px solid var(--panel-line); ' +
  'border-radius: 6px; padding: 2px 8px; cursor: pointer; } ' +
  '.panel button:hover { background: var(--panel-hover); } ' +
  '.section > summary { list-style: none; padding: 6px 12px; font-weight: 600; cursor: pointer; ' +
  'display: flex; justify-content: space-between; } ' +
  '.section > summary::-webkit-details-marker { display: none; } ' +
  '.section > summary::after { content: "▸"; opacity: 0.6; } ' +
  '.section[open] > summary::after { content: "▾"; } ' +
  '.section > summary:hover { background: var(--panel-hover); } ' +
  '.row { display: grid; grid-template-columns: 96px 1fr 18px; align-items: center; gap: 6px; padding: 3px 12px; } ' +
  '.row__label { opacity: 0.75; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } ' +
  // An edited property is marked by its name in the accent and a clear button.
  '.row--edited .row__label { opacity: 1; color: var(--panel-accent); font-weight: 600; } ' +
  '.row__clear { visibility: hidden; border: none !important; padding: 0 !important; width: 18px; height: 18px; ' +
  'line-height: 16px; opacity: 0.7; } ' +
  '.row--edited .row__clear { visibility: visible; } ' +
  '.field { display: flex; gap: 4px; min-width: 0; } ' +
  '.panel input { font: inherit; color: inherit; background: var(--panel-field); min-width: 0; ' +
  'border: 1px solid var(--panel-line); border-radius: 5px; padding: 2px 5px; height: 22px; box-sizing: border-box; ' +
  'width: 100%; user-select: text; cursor: text; } ' +
  '.panel input:focus { outline: 1.5px solid var(--panel-accent); outline-offset: -1px; } ' +
  '.panel input[type="range"] { padding: 0; accent-color: var(--panel-accent); cursor: pointer; } ' +
  // The spacing diagram: margin around padding around the element, each side's value on its edge.
  '.spacing { margin: 4px 12px; } ' +
  '.box { position: relative; display: grid; grid-template-columns: 52px 1fr 52px; ' +
  'grid-template-rows: auto 1fr auto; gap: 3px; padding: 14px 4px 4px; border-radius: 6px; } ' +
  '.box--margin { border: 1px dashed var(--panel-line); } ' +
  '.box--padding { border: 1px solid var(--panel-line); background: var(--panel-field); grid-column: 2; grid-row: 2; } ' +
  '.box__name { position: absolute; top: 1px; left: 6px; font-size: 10px; opacity: 0.6; } ' +
  '.box__side { display: flex; align-items: center; } ' +
  '.box__side input { text-align: center; padding: 2px 1px; } ' +
  '.box__side--top { grid-column: 2; grid-row: 1; } ' +
  '.box__side--bottom { grid-column: 2; grid-row: 3; } ' +
  '.box__side--left { grid-column: 1; grid-row: 2; } ' +
  '.box__side--right { grid-column: 3; grid-row: 2; } ' +
  '.box__side--edited input { border-color: var(--panel-accent); color: var(--panel-accent); font-weight: 600; } ' +
  '.box__content { grid-column: 2; grid-row: 2; min-height: 22px; border-radius: 4px; ' +
  'border: 1px dashed var(--panel-line); } ' +
  DROPDOWN_CSS +
  COLOR_PICKER_CSS;

/**
 * Steps a length by the arrow keys: 1 at a time, 10 with Shift, 0.1 with Alt; keeps its unit (`px` if it had none).
 * @returns The new value, or `null` if it isn't a single length.
 */
function stepLength(value: string, direction: 1 | -1, event: KeyboardEvent): string | null {
  const match = value.trim().match(/^(-?\d*\.?\d+)([a-z%]*)$/i);
  const [, number, unit] = match ?? [];
  if (number === undefined) {
    return null;
  }
  const amount = event.shiftKey ? 10 : event.altKey ? 0.1 : 1;
  const next = Math.round((parseFloat(number) + direction * amount) * 100) / 100;
  return `${next}${unit || 'px'}`;
}

/** The element the panel edits, and how to refill its fields. */
interface Bound {
  element: Element | null;
  readonly refreshers: (() => void)[];
}

/**
 * The style panel: its sections of properties for the picked element, each field showing the element's current value
 * (its edit, or what the page gives it) and editing it live. A change is shown as it's made and kept (one undo step)
 * when it's finished: a list picked from, a field left or Enter pressed, a colour or slider let go.
 */
export class ElementStylePanel {
  public readonly root: HTMLElement;
  private readonly title: HTMLElement;
  private readonly bound: Bound = { element: null, refreshers: [] };
  private readonly popups: { close(): void }[] = [];

  /**
   * @param onClose Called when the panel's own close button is pressed.
   */
  public constructor(onClose: () => void) {
    this.root = document.createElement('div');
    this.root.className = 'panel';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Element styles');
    const head = document.createElement('div');
    head.className = 'panel__head';
    this.title = document.createElement('span');
    this.title.className = 'panel__title';
    const reset = this.button('Reset', 'Take every edit off this element', () => {
      if (this.bound.element) {
        resetElement(this.bound.element);
      }
    });
    const close = this.button('×', 'Close styles', onClose);
    head.append(this.title, reset, close);
    const body = document.createElement('div');
    body.className = 'panel__body';
    // An open list or picker is placed where its button was: scrolling would leave it behind.
    body.addEventListener('scroll', () => this.closePopups());
    for (const section of SECTIONS) {
      body.appendChild(this.buildSection(section));
    }
    this.root.append(head, body);
  }

  /** Whether the panel is showing. */
  public get isOpen(): boolean {
    return this.root.classList.contains('panel--open');
  }

  /** Shows the panel for an element (or another one, as a new pick replaces the last). */
  public open(element: Element, name: string): void {
    // A list or picker left open belongs to the element picked before.
    this.closePopups();
    this.bound.element = element;
    this.title.textContent = `Style · ${name}`;
    this.root.classList.add('panel--open');
    this.refresh();
  }

  public close(): void {
    this.closePopups();
    this.bound.element = null;
    this.root.classList.remove('panel--open');
  }

  /** Closes any dropdown list or colour picker that's open. */
  public closePopups(): void {
    for (const popup of this.popups) {
      popup.close();
    }
  }

  /** Fills every field again from the element: after a pick, an edit, or an undo. Leaves the field being typed in. */
  public refresh(): void {
    if (this.bound.element) {
      for (const refresh of this.bound.refreshers) {
        refresh();
      }
    }
  }

  /**
   * Places the panel beside an element: to its right if there's room, else its left, else at the window's right edge;
   * its top level with the toolbar's, kept inside the window.
   */
  public place(rect: DOMRect, top: number): void {
    const width = 300;
    const gap = 10;
    const height = Math.min(560, window.innerHeight - 16);
    this.root.style.maxHeight = `${height}px`;
    let left = rect.right + gap;
    if (left + width > window.innerWidth - 8) {
      left = rect.left - gap - width >= 8 ? rect.left - gap - width : window.innerWidth - width - 8;
    }
    const panelHeight = Math.min(this.root.offsetHeight || height, height);
    this.root.style.left = `${Math.max(8, left)}px`;
    this.root.style.top = `${Math.min(Math.max(8, top), window.innerHeight - panelHeight - 8)}px`;
  }

  private button(text: string, label: string, onClick: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.title = label;
    button.setAttribute('aria-label', label);
    button.addEventListener('click', onClick);
    return button;
  }

  private buildSection(section: Section): HTMLElement {
    const details = document.createElement('details');
    details.className = 'section';
    details.open = openSections.has(section.title);
    details.addEventListener('toggle', () => {
      if (details.open) {
        openSections.add(section.title);
      } else {
        openSections.delete(section.title);
      }
    });
    const summary = document.createElement('summary');
    summary.textContent = section.title;
    details.appendChild(summary);
    if (section.spacing) {
      details.appendChild(this.buildSpacing());
    } else {
      for (const property of section.properties) {
        details.appendChild(this.buildRow(property));
      }
    }
    return details;
  }

  /** The panel's field with the keyboard, if one has it. */
  private focusedField(): Element | null {
    const shadow = this.root.getRootNode();
    return shadow instanceof ShadowRoot ? shadow.activeElement : null;
  }

  /** The value a property shows: the element's edit of it, or what the page gives it. */
  private valueOf(property: string): string {
    const element = this.bound.element;
    if (!element) {
      return '';
    }
    return editOf(element)?.styles[property] ?? getComputedStyle(element).getPropertyValue(property).trim();
  }

  private isEdited(property: string): boolean {
    const element = this.bound.element;
    return element !== null && editOf(element)?.styles[property] !== undefined;
  }

  /** Shows a value on the element while it's being chosen. */
  private preview(property: string, value: string): void {
    if (this.bound.element && value.trim() !== '') {
      previewStyle(this.bound.element, property, value.trim());
    }
  }

  /** Keeps a value (one undo step); an empty one takes the edit off. */
  private commit(property: string, value: string | null): void {
    if (this.bound.element) {
      setStyle(this.bound.element, property, value);
    }
  }

  /** Puts the element back as its kept edits have it, dropping a preview. */
  private cancelPreview(): void {
    if (this.bound.element) {
      refreshElement(this.bound.element);
    }
  }

  /**
   * Wires a typed field: shown live as it's typed, kept on Enter or leaving it, put back on Escape; a length steps with
   * the arrow keys.
   */
  private wireTextField(input: HTMLInputElement, property: string, isLength: boolean): void {
    input.addEventListener('input', () => this.preview(property, input.value));
    input.addEventListener('change', () => this.commit(property, input.value));
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        input.blur();
      } else if (event.key === 'Escape') {
        // Escape leaves the field as it was; the next one (outside it) turns the tool off.
        event.stopPropagation();
        input.value = this.valueOf(property);
        this.cancelPreview();
        input.blur();
      } else if (isLength && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        const next = stepLength(input.value, event.key === 'ArrowUp' ? 1 : -1, event);
        if (next !== null) {
          event.preventDefault();
          input.value = next;
          this.preview(property, next);
        }
      }
    });
  }

  private buildRow(property: Property): HTMLElement {
    const row = document.createElement('div');
    row.className = 'row';
    const label = document.createElement('label');
    label.className = 'row__label';
    label.textContent = property.label;
    label.title = property.name;
    const field = document.createElement('div');
    field.className = 'field';
    const clear = this.button('×', `Back to the page's own ${property.name}`, () => this.commit(property.name, null));
    clear.className = 'row__clear';
    let fill: () => void;

    switch (property.control.kind) {
      case 'select': {
        const options = property.control.options;
        const dropdown = new PanelDropdown(property.label, this.root, (value) => this.commit(property.name, value));
        this.popups.push(dropdown);
        field.appendChild(dropdown.button);
        fill = () => dropdown.set(options, this.valueOf(property.name));
        break;
      }
      case 'color': {
        const text = document.createElement('input');
        text.type = 'text';
        text.setAttribute('aria-label', property.label);
        const picker = new PanelColorPicker(
          property.label,
          this.root,
          (value) => {
            text.value = value;
            this.preview(property.name, value);
          },
          (value) => this.commit(property.name, value),
        );
        this.popups.push(picker);
        this.wireTextField(text, property.name, false);
        field.append(picker.button, text);
        fill = () => {
          const value = this.valueOf(property.name);
          text.value = value;
          picker.set(value);
        };
        break;
      }
      case 'range': {
        const { min, max, step } = property.control;
        const slider = document.createElement('input');
        slider.type = 'range';
        Object.assign(slider, { min: String(min), max: String(max), step: String(step) });
        slider.setAttribute('aria-label', property.label);
        const text = document.createElement('input');
        text.type = 'text';
        text.setAttribute('aria-label', `${property.label} value`);
        text.style.width = '52px';
        text.style.flex = 'none';
        slider.addEventListener('input', () => {
          text.value = slider.value;
          this.preview(property.name, slider.value);
        });
        slider.addEventListener('change', () => this.commit(property.name, slider.value));
        this.wireTextField(text, property.name, false);
        field.append(slider, text);
        fill = () => {
          const value = this.valueOf(property.name);
          text.value = value;
          slider.value = value;
        };
        break;
      }
      default: {
        const input = document.createElement('input');
        input.type = 'text';
        input.setAttribute('aria-label', property.label);
        input.spellcheck = false;
        this.wireTextField(input, property.name, property.control.kind === 'length');
        field.appendChild(input);
        fill = () => {
          input.value = this.valueOf(property.name);
        };
        break;
      }
    }

    this.bound.refreshers.push(() => {
      row.classList.toggle('row--edited', this.isEdited(property.name));
      // The field being typed in keeps what's typed: refills come from edits elsewhere (or undo) meanwhile.
      if (!field.contains(this.focusedField())) {
        fill();
      }
    });
    row.append(label, field, clear);
    return row;
  }

  /** The spacing section: margin and padding as a box diagram, each side's value typed on its edge. */
  private buildSpacing(): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'spacing';
    const margin = this.buildBox('margin');
    const padding = this.buildBox('padding');
    const content = document.createElement('div');
    content.className = 'box__content';
    padding.appendChild(content);
    margin.appendChild(padding);
    wrap.appendChild(margin);
    return wrap;
  }

  private buildBox(box: 'margin' | 'padding'): HTMLElement {
    const element = document.createElement('div');
    element.className = `box box--${box}`;
    const name = document.createElement('span');
    name.className = 'box__name';
    name.textContent = box;
    element.appendChild(name);
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      const property = `${box}-${side}`;
      const cell = document.createElement('div');
      cell.className = `box__side box__side--${side}`;
      const input = document.createElement('input');
      input.type = 'text';
      input.spellcheck = false;
      input.setAttribute('aria-label', `${box} ${side}`);
      input.title = `${property} (arrow keys step it; empty is the page's own)`;
      this.wireTextField(input, property, true);
      cell.appendChild(input);
      element.appendChild(cell);
      this.bound.refreshers.push(() => {
        cell.classList.toggle('box__side--edited', this.isEdited(property));
        if (this.focusedField() !== input) {
          input.value = this.valueOf(property);
        }
      });
    }
    return element;
  }
}
