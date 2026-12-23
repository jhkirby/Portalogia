// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import { useCallback, useEffect, useRef, useState } from 'react';
import { FILTER_INPUT_CLASS } from './SearchControls';

/** The attribute that numbers each selectable result, so the keyboard can find, scroll to and open it. */
export const RESULT_INDEX_ATTR = 'data-result-index';

/** Marks a result's bookmark star, which Left and Right move to and from in a one-column list. */
export const RESULT_STAR_ATTR = 'data-result-star';

/** Which part of the highlighted result has it: the result itself (its link), or its bookmark star. */
export type ResultPart = 'main' | 'star';

/** Whether a key press is someone typing into a field, which the page's keys must leave alone. */
function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)
  );
}

/**
 * How many results sit side by side in the list's first row: 1 for the website rows, up to 3 for the video grid
 * (fewer in a narrow window). Read from the layout, so the arrow keys follow what's on screen.
 * @param list The list's element.
 */
function columnsOf(list: Element): number {
  const items = Array.from(list.querySelectorAll<HTMLElement>(`[${RESULT_INDEX_ATTR}]`));
  const firstTop = items[0]?.offsetTop;
  return Math.max(1, items.filter((item) => item.offsetTop === firstTop).length);
}

/**
 * The page's keyboard:
 * - `/` puts the caret in the filter field, from anywhere on the page but a field; Escape there leaves it (the
 *   field's own handler).
 * - Up and Down (and, in a grid, Left and Right) move a highlight over the shown results, which looks like the hover;
 *   Up from the first goes back to the filter. Enter opens the highlighted result, as a click on it would.
 * - In a one-column list whose rows have a bookmark star, Left moves the highlight onto the row's star and Right back
 *   to the row; Enter on the star toggles it. Up and Down keep to the same part.
 * The highlight resets whenever the shown list changes (another category, filter text, more results).
 * @param options.count How many results are shown.
 * @param options.listKey Changes whenever the shown list does.
 * @param options.enabled Off while something else has the keyboard (the image viewer).
 * @returns The highlighted result's index (or `null`) and part, and `select` for the pointer to keep one highlight.
 */
export function useResultKeys({ count, listKey, enabled }: { count: number; listKey: string; enabled: boolean }) {
  const [selection, setSelection] = useState<{ readonly index: number; readonly part: ResultPart } | null>(null);
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const selected = selection?.index ?? null;
  const part: ResultPart = selection?.part ?? 'main';

  const select = useCallback((index: number | null, nextPart: ResultPart = 'main'): void => {
    setSelection(index === null ? null : { index, part: nextPart });
  }, []);

  useEffect(() => {
    setSelection(null);
  }, [listKey]);

  // The highlighted result stays in view, clear of the sticky header (`scroll-margin-top` in the stylesheet).
  useEffect(() => {
    if (selected !== null) {
      document.querySelector(`[${RESULT_INDEX_ATTR}="${selected}"]`)?.scrollIntoView({ block: 'nearest' });
    }
  }, [selected]);

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || isTyping(event.target)) {
        return;
      }
      if (event.key === '/') {
        const filter = document.querySelector<HTMLInputElement>(`.${FILTER_INPUT_CLASS}`);
        if (filter) {
          event.preventDefault();
          filter.focus();
          filter.select();
        }
        return;
      }
      // A focused control (a drop-down, the star) keeps its own keys.
      if (event.target instanceof HTMLButtonElement && event.key !== 'Escape') {
        return;
      }
      const current = selectionRef.current?.index ?? null;
      const currentPart = selectionRef.current?.part ?? 'main';
      const list = document.querySelector(`[${RESULT_INDEX_ATTR}]`)?.parentElement;
      if (count === 0 || !list) {
        return;
      }
      const columns = columnsOf(list);
      const hasStar = (index: number): boolean =>
        document.querySelector(`[${RESULT_INDEX_ATTR}="${index}"] [${RESULT_STAR_ATTR}]`) !== null;
      let next: number | null | undefined;
      let nextPart: ResultPart = currentPart;
      switch (event.key) {
        case 'ArrowDown':
          next = current === null ? 0 : Math.min(current + columns, count - 1);
          break;
        case 'ArrowUp':
          if (current !== null && current < columns) {
            // From the top row, back to the filter field.
            event.preventDefault();
            setSelection(null);
            document.querySelector<HTMLInputElement>(`.${FILTER_INPUT_CLASS}`)?.focus();
            return;
          }
          next = current === null ? undefined : current - columns;
          break;
        case 'ArrowRight':
          if (columns > 1) {
            next = current === null ? 0 : Math.min(current + 1, count - 1);
          } else if (current !== null && currentPart === 'star') {
            next = current;
            nextPart = 'main';
          }
          break;
        case 'ArrowLeft':
          if (columns > 1) {
            next = current !== null ? Math.max(current - 1, 0) : undefined;
          } else if (current !== null && currentPart === 'main' && hasStar(current)) {
            next = current;
            nextPart = 'star';
          }
          break;
        case 'Enter':
          if (current !== null) {
            event.preventDefault();
            const item = `[${RESULT_INDEX_ATTR}="${current}"]`;
            const target =
              currentPart === 'star'
                ? document.querySelector<HTMLElement>(`${item} [${RESULT_STAR_ATTR}]`)
                : document.querySelector<HTMLElement>(`${item} a[href]`);
            target?.click();
          }
          return;
        case 'Escape':
          setSelection(null);
          return;
        default:
          return;
      }
      if (next !== undefined && next !== null) {
        event.preventDefault();
        setSelection({ index: next, part: nextPart === 'star' && hasStar(next) ? 'star' : 'main' });
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [count, enabled]);

  return { selected, part, select };
}
