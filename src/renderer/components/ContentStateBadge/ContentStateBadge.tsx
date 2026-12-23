// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import { useEffect, useState } from 'react';
import type { ContentState } from '@shared/tab-state';

/** The DOM event a note's, PDF's or terminal's preload raises on `window` as main tells it the tab's state. */
export const CONTENT_STATE_EVENT = 'portalogia-content-state';

/** Each state's name, as the badge shows it. */
const STATE_NAMES: Readonly<Record<ContentState, string>> = {
  unfocused: 'Unfocused',
  focused: 'Focused',
  editing: 'Editing',
};

/** The keys that move between the states, for the badge's tooltip (one line: the chrome's tooltips don't wrap). */
const STATE_KEYS = 'Unfocused: Esc → Focused, Shift+Esc → Editing  ·  Focused or Editing: Shift+Esc → Unfocused';

interface ContentStateBadgeProps {
  /** How the tab's page is held. */
  readonly state: ContentState;
  /**
   * Where its tooltip is drawn: the chrome's own tooltips (`chromeTooltips`) in the chrome's stat bars, the native one
   * in a page's own (a note, PDF or terminal), which has none of the chrome's.
   */
  readonly tooltip: 'chrome' | 'native';
}

/**
 * The last item in a stat bar, at its far right: the tab's state (`ContentState`) in a bubble, the keys between the
 * states in its tooltip. Its class leaves out `status__item`, so the stat items a page reads out for the chrome's bar
 * never include it.
 */
export function ContentStateBadge({ state, tooltip }: ContentStateBadgeProps) {
  const keys = STATE_KEYS;
  return (
    <span className="content-state-badge">
      <span
        className={`content-state-badge__bubble content-state-badge__bubble--${state}${tooltip === 'chrome' ? ' chrome-tooltip' : ''}`}
        aria-live="polite"
        aria-label={`${STATE_NAMES[state]}. ${keys}`}
        data-tooltip={tooltip === 'chrome' ? keys : undefined}
        title={tooltip === 'native' ? keys : undefined}
      >
        {STATE_NAMES[state]}
      </span>
    </span>
  );
}

/**
 * Reads the state main last told this page (a note, PDF or terminal; its preload keeps it on `<html>`'s
 * `data-content-state`), kept current.
 * @returns The page's state; `null` with none (nothing loaded in it), and until main has said.
 */
export function usePageContentState(): ContentState | null {
  const read = (): ContentState | null => {
    const value = document.documentElement.dataset.contentState;
    return value === 'unfocused' || value === 'focused' || value === 'editing' ? value : null;
  };
  const [state, setState] = useState<ContentState | null>(read);
  useEffect(() => {
    const sync = (): void => setState(read());
    window.addEventListener(CONTENT_STATE_EVENT, sync);
    sync();
    return () => window.removeEventListener(CONTENT_STATE_EVENT, sync);
  }, []);
  return state;
}
