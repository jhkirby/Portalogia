// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-12

import { useEffect, useRef } from 'react';

/** The DOM event a note's or PDF's preload raises on `window` for the right-click menu's Highlight. */
export const HIGHLIGHT_SELECTION_EVENT = 'portalogia-highlight-selection';

/**
 * Runs `highlight` when the page's right-click menu asks for the selection to be highlighted (main's
 * `TabManager.runPageMenuAction`), whether or not the highlighter is on.
 * @param highlight Marks what's selected, as a press with the highlighter would; the latest one given is run.
 */
export function useHighlightSelectionRequest(highlight: () => void): void {
  const highlightRef = useRef(highlight);
  highlightRef.current = highlight;
  useEffect(() => {
    const onRequest = (): void => highlightRef.current();
    window.addEventListener(HIGHLIGHT_SELECTION_EVENT, onRequest);
    return () => window.removeEventListener(HIGHLIGHT_SELECTION_EVENT, onRequest);
  }, []);
}
