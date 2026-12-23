// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-09

import type {
  LoadedCategory,
  SearchCategory,
  SearchEngine,
  SearchFetchResult,
  SearchQuota,
  SearchResultByCategory,
  SearchTime,
} from '@shared/search';
import type { SearchKeyStore } from './SearchKeyStore';
import type { SearchProvider } from './SearchProvider';
import type { SearchQuotaStore } from './SearchQuotaStore';
import type { SearchSettingsStore } from './SearchSettingsStore';

/** One category's results as a tab holds them, with the time filter they were fetched with. */
interface HeldCategory<C extends SearchCategory> {
  readonly time: SearchTime;
  readonly loaded: LoadedCategory<SearchResultByCategory[C]>;
}

/** A tab's last results page: its query, and each category it has opened. */
interface HeldResults {
  readonly query: string;
  categories: { [C in SearchCategory]?: HeldCategory<C> };
}

/** What makes two results the same one, so a Load more that overlaps the last batch doesn't show it twice. */
function resultKey(category: SearchCategory, item: SearchResultByCategory[SearchCategory]): string {
  return category === 'images' ? (item as SearchResultByCategory['images']).imageUrl : (item as { url: string }).url;
}

/**
 * The search results feature's main-process side: fetches results for a results page, and keeps the three stores
 * (quota, key, Google setting).
 *
 * **Results are only ever held in RAM**, and only for each tab's last results page — what Brave's terms call
 * "transient storage required for operation" — so going Back to it, or reloading it, costs no request. They're
 * dropped when the tab searches something else, when the results page is no longer in the tab's Back/Forward history
 * (`keepOnly`), when the tab closes (`forgetTab`), and when the app quits. Nothing here is ever written anywhere.
 */
export class SearchService {
  private readonly held = new Map<string, HeldResults>();
  private readonly listeners = new Set<() => void>();
  /** The requests running now, by tab and category, so a second identical one (a double click) waits on the first. */
  private readonly running = new Map<string, Promise<SearchFetchResult<unknown>>>();

  public constructor(
    private readonly provider: SearchProvider,
    private readonly quota: SearchQuotaStore,
    private readonly keys: SearchKeyStore,
    private readonly settings: SearchSettingsStore,
  ) {
    quota.onChange(() => this.notify());
  }

  /**
   * Listens for anything the chrome draws changing: the quota (the address bar's toggle) or the Google setting.
   * @returns A function that stops listening.
   */
  public onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }

  /** The month's allowance. */
  public getQuota(): SearchQuota {
    return this.quota.get();
  }

  /** Where Search mode's text goes. */
  public getEngine(): SearchEngine {
    return this.settings.getEngine();
  }

  /** Changes where Search mode's text goes (the toolbar's Google button). */
  public setEngine(engine: SearchEngine): void {
    if (this.settings.setEngine(engine)) {
      this.notify();
    }
  }

  /** Whether a key is set (saved, or `.env`'s in dev). The key itself never leaves main. */
  public hasKey(): boolean {
    return this.keys.has();
  }

  /**
   * Saves a key typed into the results page's Connect form.
   * @returns Whether it was saved.
   */
  public setKey(raw: unknown): boolean {
    return this.keys.set(raw);
  }

  /**
   * A category's results for a tab's results page: the ones held for it, or a request for them.
   * @param tabId The tab whose results page asks.
   * @param category Which category.
   * @param query What it searches for.
   * @param time How recent (ignored for images, which Brave can't filter by time).
   * @param more Whether this is Load more (one request for the next batch, appended).
   */
  public async fetch<C extends SearchCategory>(
    tabId: string,
    category: C,
    query: string,
    time: SearchTime,
    more: boolean,
  ): Promise<SearchFetchResult<SearchResultByCategory[C]>> {
    const runKey = `${tabId}\u0000${category}`;
    const pending = this.running.get(runKey);
    if (pending) {
      await pending.catch(() => undefined);
    }
    const work = this.fetchNow(tabId, category, query, category === 'images' ? 'any' : time, more);
    this.running.set(runKey, work as Promise<SearchFetchResult<unknown>>);
    try {
      return await work;
    } finally {
      if (this.running.get(runKey) === work) {
        this.running.delete(runKey);
      }
    }
  }

  private async fetchNow<C extends SearchCategory>(
    tabId: string,
    category: C,
    query: string,
    time: SearchTime,
    more: boolean,
  ): Promise<SearchFetchResult<SearchResultByCategory[C]>> {
    let entry = this.held.get(tabId);
    if (!entry || entry.query !== query) {
      entry = { query, categories: {} };
      this.held.set(tabId, entry);
    }
    const current = entry.categories[category] as HeldCategory<C> | undefined;
    const same = current !== undefined && current.time === time;
    if (same && !more) {
      return { ok: true, loaded: current.loaded };
    }
    if (more && (!same || !current.loaded.hasMore)) {
      return same ? { ok: true, loaded: current.loaded } : { ok: false, reason: 'bad-response' };
    }
    if (this.quota.get().exhausted) {
      return { ok: false, reason: 'quota' };
    }
    const key = this.keys.get();
    if (key === null) {
      return { ok: false, reason: 'no-key' };
    }

    const page = more && same ? current.loaded.pages : 0;
    const response = await this.provider.search({ category, query, page, time }, key);
    this.quota.record(response.quota, !response.ok && response.reason === 'quota');
    if (!response.ok) {
      return { ok: false, reason: response.reason };
    }

    const before = more && same ? current.loaded.items : [];
    const seen = new Set(before.map((item) => resultKey(category, item)));
    const added = response.items.filter((item) => {
      const itemKey = resultKey(category, item);
      if (seen.has(itemKey)) {
        return false;
      }
      seen.add(itemKey);
      return true;
    });
    const loaded: LoadedCategory<SearchResultByCategory[C]> = {
      items: [...before, ...added],
      hasMore: response.hasMore,
      pages: page + 1,
    };
    // The tab may have searched something else (or closed) while this one was out: only keep it if it still applies.
    const latest = this.held.get(tabId);
    if (latest && latest.query === query) {
      (latest.categories as Record<string, HeldCategory<C>>)[category] = { time, loaded };
    }
    return { ok: true, loaded };
  }

  /**
   * Drops a tab's held results unless its last results page is still somewhere in its Back/Forward history.
   * @param tabId The tab that navigated.
   * @param stillReachable Whether a history entry is a results page for the held query.
   */
  public keepOnly(tabId: string, stillReachable: (query: string) => boolean): void {
    const entry = this.held.get(tabId);
    if (entry && !stillReachable(entry.query)) {
      this.held.delete(tabId);
    }
  }

  /** Drops everything a closed tab held. */
  public forgetTab(tabId: string): void {
    this.held.delete(tabId);
    for (const runKey of this.running.keys()) {
      if (runKey.startsWith(`${tabId}\u0000`)) {
        this.running.delete(runKey);
      }
    }
  }

  /** How many tabs hold results (tests). */
  public heldTabCount(): number {
    return this.held.size;
  }

  /** Stops the quota's reset timer and drops everything held (app quit). */
  public dispose(): void {
    this.held.clear();
    this.quota.dispose();
  }
}
