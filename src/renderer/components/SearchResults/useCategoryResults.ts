// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-09

import { useCallback, useRef, useState } from 'react';
import type {
  LoadedCategory,
  SearchCategory,
  SearchErrorReason,
  SearchResultByCategory,
  SearchTime,
} from '@shared/search';

/** One category's state on the page. */
export interface CategoryState<T> {
  readonly loaded: LoadedCategory<T> | null;
  /** `'first'` while the first batch loads, `'more'` during Load more. */
  readonly loading: 'first' | 'more' | null;
  readonly error: SearchErrorReason | null;
  readonly time: SearchTime;
}

const EMPTY: CategoryState<never> = { loaded: null, loading: null, error: null, time: 'any' };

/** Every category's state at once. */
export type AllCategories = { readonly [C in SearchCategory]: CategoryState<SearchResultByCategory[C]> };

/**
 * The results page's data: each category's loaded results, its loading and error state, and the actions that ask
 * main for more. Nothing is fetched here by itself — the page asks for a category when it's shown (lazily), for more
 * on Load more, and again when a time filter changes. Main answers from the tab's RAM-held results when it can.
 * @param query What the page searches for.
 */
export function useCategoryResults(query: string) {
  const [state, setState] = useState<AllCategories>({ web: EMPTY, images: EMPTY, videos: EMPTY });
  // Read synchronously by `load`, so two quick calls can't both start the same first request.
  const stateRef = useRef(state);
  stateRef.current = state;

  const load = useCallback(
    async (category: SearchCategory, options: { more?: boolean; time?: SearchTime } = {}): Promise<void> => {
      const api = window.portalogiaSearch;
      const current = stateRef.current[category];
      if (!api || current.loading) {
        return;
      }
      const more = options.more ?? false;
      const time = options.time ?? current.time;
      const patch = (next: Partial<CategoryState<unknown>>): void => {
        setState((all) => {
          const updated = { ...all, [category]: { ...all[category], ...next } } as AllCategories;
          stateRef.current = updated;
          return updated;
        });
      };
      patch({ loading: more ? 'more' : 'first', error: null, time, ...(more ? {} : { loaded: null }) });
      try {
        const result = await api.fetch(category, query, time, more);
        if (result.ok) {
          patch({ loading: null, loaded: result.loaded as LoadedCategory<unknown> });
        } else {
          patch({ loading: null, error: result.reason });
        }
      } catch {
        patch({ loading: null, error: 'network' });
      }
    },
    [query],
  );

  return { state, load };
}
