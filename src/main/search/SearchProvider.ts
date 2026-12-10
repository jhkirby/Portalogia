// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-09

import type { SearchCategory, SearchErrorReason, SearchResultByCategory, SearchTime } from '@shared/search';

/** One request for results: which category, what query, which page of it, and how recent. */
export interface SearchRequest<C extends SearchCategory = SearchCategory> {
  readonly category: C;
  readonly query: string;
  /** Which Load more this is: 0 for the first batch, 1 for the first Load more, and so on. */
  readonly page: number;
  readonly time: SearchTime;
}

/** The month's allowance as one response reported it (`SearchQuotaStore` keeps it). */
export interface QuotaReading {
  /** The monthly request cap, or `null` when the plan reports none (`0`). */
  readonly limit: number | null;
  readonly remaining: number | null;
  /** Seconds until the monthly window starts over. */
  readonly resetSeconds: number | null;
}

/** What a provider answered: one batch, or why not — with whatever it learned about the quota either way. */
export type SearchResponse<C extends SearchCategory = SearchCategory> =
  | {
      readonly ok: true;
      readonly items: readonly SearchResultByCategory[C][];
      readonly hasMore: boolean;
      readonly quota: QuotaReading | null;
    }
  | {
      readonly ok: false;
      readonly reason: SearchErrorReason;
      readonly quota: QuotaReading | null;
    };

/**
 * Where results come from. Brave's Search API is the only one today; a self-hosted SearXNG could be added behind the
 * same interface without the results page changing. Safe search is not part of the interface on purpose: every
 * provider must always ask for its strictest setting.
 */
export interface SearchProvider {
  search<C extends SearchCategory>(request: SearchRequest<C>, apiKey: string): Promise<SearchResponse<C>>;
}
