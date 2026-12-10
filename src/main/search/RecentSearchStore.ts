// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { MAX_SEARCH_QUERY_LENGTH } from '@shared/search';

/** How many searches are kept: plenty to look back through, and small enough to scan on every keystroke. */
export const RECENT_SEARCHES_MAX = 200;

/** One search typed into the address bar in Search mode: the words, and when. */
export interface RecentSearch {
  readonly query: string;
  readonly timestamp: number;
}

/** Shape validated on every read: the file is untrusted input, like any other file on disk. */
const recentSearchFileSchema = z.array(
  z.object({
    query: z.string().min(1).max(MAX_SEARCH_QUERY_LENGTH),
    timestamp: z.number().finite(),
  }),
);

/**
 * The searches typed into the address bar in Search mode, for its dropdown to offer again, as URL mode offers recent
 * pages from the history. Only the words typed are kept, never anything a search returned. Stored as JSON in the
 * app's user-data folder, newest first, each search once (at its latest use, matched without regard to case), capped
 * at `RECENT_SEARCHES_MAX`. Cleared with the history (`removeSince`).
 */
export class RecentSearchStore {
  private searches: RecentSearch[];
  private timer: ReturnType<typeof setTimeout> | null = null;

  private static readonly SAVE_DEBOUNCE_MS = 800;

  /**
   * @param filePath Where to read and write the JSON file; `null` keeps them in memory only (tests).
   * @param now The clock, for tests.
   */
  public constructor(
    private readonly filePath: string | null,
    private readonly now: () => number = Date.now,
  ) {
    this.searches = this.load();
  }

  /**
   * Records a search, moving it to the front if it was made before.
   * @param query The words searched for; blank text is ignored.
   */
  public add(query: string): void {
    const trimmed = query.trim().slice(0, MAX_SEARCH_QUERY_LENGTH);
    if (!trimmed) {
      return;
    }
    const key = trimmed.toLowerCase();
    this.searches = [
      { query: trimmed, timestamp: this.now() },
      ...this.searches.filter((search) => search.query.toLowerCase() !== key),
    ].slice(0, RECENT_SEARCHES_MAX);
    this.scheduleSave();
  }

  /**
   * The recent searches that contain the typed text (without regard to case), newest first. Ones that start with it
   * come before ones that only contain it, as a typed search is most often the start of an earlier one.
   * @param text What's typed so far; blank matches nothing.
   * @param max How many to return at most.
   */
  public matching(text: string, max: number): readonly string[] {
    const needle = text.trim().toLowerCase();
    if (!needle) {
      return [];
    }
    const starts: string[] = [];
    const contains: string[] = [];
    for (const { query } of this.searches) {
      const lower = query.toLowerCase();
      if (lower.startsWith(needle)) {
        starts.push(query);
      } else if (lower.includes(needle)) {
        contains.push(query);
      }
    }
    return [...starts, ...contains].slice(0, Math.max(0, max));
  }

  /**
   * Deletes every search made at or after a moment, as Clear History does with visits.
   * @param since Milliseconds since the epoch; `null` deletes all of them.
   * @returns How many were deleted.
   */
  public removeSince(since: number | null): number {
    const before = this.searches.length;
    this.searches = since === null ? [] : this.searches.filter((search) => search.timestamp < since);
    const removed = before - this.searches.length;
    if (removed > 0) {
      this.scheduleSave();
    }
    return removed;
  }

  /** Writes any pending change now: call on quit so the last searches aren't lost. */
  public flush(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
      this.persist();
    }
  }

  private scheduleSave(): void {
    if (this.filePath === null) {
      return;
    }
    if (this.timer !== null) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      this.persist();
    }, RecentSearchStore.SAVE_DEBOUNCE_MS);
  }

  /** @returns The searches on disk, or none if the file is missing or doesn't parse. */
  private load(): RecentSearch[] {
    if (this.filePath === null || !existsSync(this.filePath)) {
      return [];
    }
    try {
      const parsed = recentSearchFileSchema.safeParse(JSON.parse(readFileSync(this.filePath, 'utf8')));
      return parsed.success ? parsed.data.slice(0, RECENT_SEARCHES_MAX) : [];
    } catch {
      return [];
    }
  }

  private persist(): void {
    if (this.filePath === null) {
      return;
    }
    try {
      writeFileSync(this.filePath, JSON.stringify(this.searches), 'utf8');
    } catch {
      // A failed write loses only the newest searches; the next change tries again.
    }
  }
}
