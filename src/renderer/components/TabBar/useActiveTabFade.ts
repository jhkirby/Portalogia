// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * How long the active background takes to fade out of the tab that was active and into the newly active one: the
 * same timing as the page frame's border fading in and out (`.tab-content__frame`), so the two read as one change.
 */
const FADE_MS = 160;
const FADE_EASING = 'ease-out';

/** How long after a press on a tab its activation still counts as a click (which shows a ripple, not a fade). */
const CLICK_WINDOW_MS = 600;

/**
 * Crossfades the active tab's background from the tab that was active to the
 * one that is now, when the switch comes from the keyboard (Ctrl+Left/Right,
 * wrapping round included): it fades out of the one and into the other at
 * once, rather than moving between them. A click shows its ripple instead,
 * and a tab that just opened, one that just closed, or a whole new workspace
 * switches at once.
 *
 * Each fading background is drawn in its tab's own effects layer
 * (`.tab-bar__fade-layer`), under the title. The new tab shows no background
 * of its own until its fade ends (`data-fade-target`).
 * @param barRef The strip element, whose `.tab-bar__tab[data-tab-id]` children are the tabs.
 * @param activeTabId The active tab.
 * @param workspaceId The workspace the strip shows.
 * @param tabIds The strip's tab ids.
 * @returns A press handler for the strip, which tells a click apart from a keyboard switch.
 */
export function useActiveTabFade(
  barRef: RefObject<HTMLElement | null>,
  activeTabId: string | null,
  workspaceId: string | null,
  tabIds: readonly string[],
): (pressedTabId: string | null) => void {
  const previousRef = useRef({ activeTabId, workspaceId, tabIds });
  const pressRef = useRef<{ id: string; at: number } | null>(null);

  useLayoutEffect(() => {
    const previous = previousRef.current;
    previousRef.current = { activeTabId, workspaceId, tabIds };
    const bar = barRef.current;
    const from = previous.activeTabId;
    const to = activeTabId;
    const press = pressRef.current;
    const clicked = press !== null && press.id === to && performance.now() - press.at < CLICK_WINDOW_MS;
    if (
      !bar ||
      from === null ||
      to === null ||
      from === to ||
      clicked ||
      previous.workspaceId !== workspaceId ||
      !tabIds.includes(from) ||
      !previous.tabIds.includes(to) ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const tabs = Array.from(bar.querySelectorAll<HTMLElement>('.tab-bar__tab[data-tab-id]'));
    const fromTab = tabs.find((tab) => tab.dataset['tabId'] === from);
    const toTab = tabs.find((tab) => tab.dataset['tabId'] === to);
    if (!fromTab || !toTab) {
      return;
    }
    const fades = [
      { tab: fromTab, opacity: ['1', '0'] },
      { tab: toTab, opacity: ['0', '1'] },
    ].flatMap(({ tab, opacity }) => {
      const layer = tab.querySelector<HTMLElement>('.tab-bar__fade-layer');
      if (!layer) {
        return [];
      }
      const piece = document.createElement('span');
      piece.className = 'tab-bar__active-fade';
      layer.append(piece);
      const animation = piece.animate({ opacity }, { duration: FADE_MS, easing: FADE_EASING, fill: 'forwards' });
      return [{ piece, animation }];
    });
    toTab.dataset['fadeTarget'] = '';
    const finish = (): void => {
      delete toTab.dataset['fadeTarget'];
      fades.forEach(({ piece }) => piece.remove());
    };
    // Both run the same timing, so the first to end means both have.
    void fades[0]?.animation.finished.then(finish, finish);
    if (fades.length === 0) {
      finish();
    }
    // Only an actual change of the active tab fades; the strip's other changes are read as they are then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTabId, workspaceId]);

  return (pressedTabId) => {
    pressRef.current = pressedTabId === null ? null : { id: pressedTabId, at: performance.now() };
  };
}
