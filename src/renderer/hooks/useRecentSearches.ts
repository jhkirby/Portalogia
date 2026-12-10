// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import { useEffect, useState } from 'react';

/** How long typing must pause before main is asked, as `useHistorySuggestions` waits. */
const DEBOUNCE_MS = 60;

/**
 * The recent searches made from the address bar that contain what's typed, newest first: what Search mode's dropdown
 * offers, as URL mode offers recent pages (`useHistorySuggestions`). They live in main (`RecentSearchStore`), so
 * this asks as the text changes; an answer for older text is dropped.
 * @param query The text typed so far; blank lists nothing.
 * @param enabled Whether the dropdown can show (the bar is focused, in Search mode).
 * @returns The matching searches.
 */
export function useRecentSearches(query: string, enabled: boolean): readonly string[] {
  const [matches, setMatches] = useState<readonly string[]>([]);

  useEffect(() => {
    const needle = query.trim();
    if (!enabled || !needle) {
      setMatches([]);
      return undefined;
    }
    let isStale = false;
    const timer = window.setTimeout(() => {
      void window.portalogia.recentSearches(needle).then((result) => {
        if (!isStale && result.ok) {
          setMatches(result.data);
        }
      });
    }, DEBOUNCE_MS);
    return () => {
      isStale = true;
      window.clearTimeout(timer);
    };
  }, [query, enabled]);

  return matches;
}
