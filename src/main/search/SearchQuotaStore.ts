// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-09

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import type { SearchQuota } from '@shared/search';
import type { QuotaReading } from './SearchProvider';

/** Shape validated on every read — the file is untrusted input, like any other file on disk. Numbers only. */
const quotaFileSchema = z.object({
  limit: z.number().int().nonnegative().nullable(),
  remaining: z.number().int().nonnegative().nullable(),
  resetsAt: z.number().nonnegative().nullable(),
  exhausted: z.boolean(),
});

/** The quota before any response has said anything: no cap known, nothing refused. */
const UNKNOWN: SearchQuota = { limit: null, remaining: null, resetsAt: null, exhausted: false };

/**
 * The first moment of the next calendar month in UTC, when Brave starts the monthly allowance over.
 * @param now The current time (ms since the epoch).
 */
export function startOfNextUtcMonth(now: number): number {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
}

/**
 * The month's search allowance, as Brave's responses last reported it. Kept in `search-quota.json` so the address bar
 * still knows searches have run out after a restart. It holds four numbers and a flag — never a query or a result.
 *
 * Searches are refused (`exhausted`) once a response says none remain, or Brave refuses one for the month's quota,
 * until the reset time it gave (or, with none given, the start of the next UTC month). A timer clears it then, and
 * a check at construction clears one that ran out while the app was closed.
 */
export class SearchQuotaStore {
  private quota: SearchQuota;
  private resetTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly listeners = new Set<() => void>();

  /**
   * @param filePath Where to keep it, or `null` to keep it in memory only (tests).
   * @param now The clock (injectable for tests).
   */
  public constructor(
    private readonly filePath: string | null,
    private readonly now: () => number = Date.now,
  ) {
    this.quota = this.load();
    this.expireIfDue();
    this.scheduleReset();
  }

  private load(): SearchQuota {
    if (this.filePath === null || !existsSync(this.filePath)) {
      return UNKNOWN;
    }
    try {
      const parsed = quotaFileSchema.safeParse(JSON.parse(readFileSync(this.filePath, 'utf8')));
      return parsed.success ? parsed.data : UNKNOWN;
    } catch {
      return UNKNOWN;
    }
  }

  private save(): void {
    if (this.filePath === null) {
      return;
    }
    try {
      writeFileSync(this.filePath, JSON.stringify(this.quota), 'utf8');
    } catch {
      // Not being able to remember it only means a restart forgets the count; the next response tells it again.
    }
  }

  /** The current allowance. */
  public get(): SearchQuota {
    this.expireIfDue();
    return this.quota;
  }

  /**
   * Listens for the allowance changing (a response's new count, running out, starting over).
   * @returns A function that stops listening.
   */
  public onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Takes in what a response reported.
   * @param reading The response's monthly figures, if it had any.
   * @param refusedForQuota Whether Brave refused the request because the month's allowance (or credit) is used up.
   */
  public record(reading: QuotaReading | null, refusedForQuota: boolean): void {
    const now = this.now();
    const resetsAt =
      reading?.resetSeconds !== null && reading?.resetSeconds !== undefined
        ? now + reading.resetSeconds * 1000
        : (this.quota.resetsAt ?? null);
    const next: SearchQuota = {
      limit: reading ? reading.limit : this.quota.limit,
      remaining: reading ? reading.remaining : this.quota.remaining,
      resetsAt,
      exhausted: refusedForQuota || (reading?.remaining === 0 && reading.limit !== null),
    };
    const settled: SearchQuota =
      next.exhausted && (next.resetsAt === null || next.resetsAt <= now)
        ? { ...next, resetsAt: startOfNextUtcMonth(now) }
        : next;
    this.replace(settled);
  }

  private replace(next: SearchQuota): void {
    const changed =
      next.limit !== this.quota.limit ||
      next.remaining !== this.quota.remaining ||
      next.exhausted !== this.quota.exhausted ||
      next.resetsAt !== this.quota.resetsAt;
    this.quota = next;
    if (!changed) {
      return;
    }
    this.save();
    this.scheduleReset();
    this.listeners.forEach((listener) => listener());
  }

  /** Starts the month over if its reset time has passed. */
  private expireIfDue(): void {
    if (this.quota.exhausted && this.quota.resetsAt !== null && this.quota.resetsAt <= this.now()) {
      this.replace({ limit: this.quota.limit, remaining: this.quota.limit, resetsAt: null, exhausted: false });
    }
  }

  /** Arms the timer that turns searching back on at the reset time. */
  private scheduleReset(): void {
    if (this.resetTimer) {
      clearTimeout(this.resetTimer);
      this.resetTimer = null;
    }
    if (!this.quota.exhausted || this.quota.resetsAt === null) {
      return;
    }
    // setTimeout can't wait longer than ~24.8 days; a longer wait re-arms itself when it fires.
    const wait = Math.min(Math.max(0, this.quota.resetsAt - this.now()), 2 ** 31 - 1);
    this.resetTimer = setTimeout(() => {
      this.resetTimer = null;
      this.expireIfDue();
      this.scheduleReset();
    }, wait);
    this.resetTimer.unref?.();
  }

  /** Stops the reset timer (app quit, tests). */
  public dispose(): void {
    if (this.resetTimer) {
      clearTimeout(this.resetTimer);
      this.resetTimer = null;
    }
  }
}
