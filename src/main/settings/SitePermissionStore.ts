// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-23

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import type { SitePermission } from '@shared/ipc-contract';

const entrySchema = z.object({
  origin: z.string().min(1).max(300),
  permission: z.string().min(1).max(64),
  grantedAt: z.number(),
});

/** Shape validated on every read: a file on disk is untrusted input. */
const fileSchema = z.object({
  granted: z.array(entrySchema).max(5000).default([]),
  revoked: z
    .array(entrySchema.omit({ grantedAt: true }))
    .max(5000)
    .default([]),
});

/**
 * What each site was allowed (Privacy → Site permissions), and what the user took back, as JSON in the user-data
 * folder. A taken-back permission is refused to that site from then on. Writes are debounced like `AdBlockStore`'s:
 * a video page can ask for full screen many times in a row.
 */
export class SitePermissionStore {
  private granted: SitePermission[];
  private revoked: { origin: string; permission: string }[];
  private timer: ReturnType<typeof setTimeout> | null = null;

  private static readonly SAVE_DEBOUNCE_MS = 500;

  /**
   * @param filePath Where the JSON is kept.
   * @param now The current time in ms; injectable for tests.
   */
  public constructor(
    private readonly filePath: string,
    private readonly now: () => number = Date.now,
  ) {
    const loaded = this.load();
    this.granted = loaded.granted;
    this.revoked = loaded.revoked;
  }

  /** @returns The grants, most recent first. */
  public list(): readonly SitePermission[] {
    return [...this.granted].sort((a, b) => b.grantedAt - a.grantedAt);
  }

  /** @returns Whether the user took this permission back from this site. */
  public isRevoked(origin: string, permission: string): boolean {
    return this.revoked.some((entry) => entry.origin === origin && entry.permission === permission);
  }

  /** Notes a grant: a new one is added, a repeated one has its time brought up to date. */
  public recordGrant(origin: string, permission: string): void {
    const existing = this.granted.find((entry) => entry.origin === origin && entry.permission === permission);
    const grantedAt = this.now();
    this.granted = existing
      ? this.granted.map((entry) => (entry === existing ? { ...entry, grantedAt } : entry))
      : [...this.granted, { origin, permission, grantedAt }];
    this.scheduleSave();
  }

  /** Takes a permission back from a site: it leaves the list and is refused from then on. */
  public revoke(origin: string, permission: string): void {
    this.granted = this.granted.filter((entry) => !(entry.origin === origin && entry.permission === permission));
    if (!this.isRevoked(origin, permission)) {
      this.revoked = [...this.revoked, { origin, permission }];
    }
    this.scheduleSave();
  }

  /** Writes any pending change now; call before the app quits. */
  public flush(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
      this.save();
    }
  }

  private scheduleSave(): void {
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      this.save();
    }, SitePermissionStore.SAVE_DEBOUNCE_MS);
  }

  private load(): z.infer<typeof fileSchema> {
    if (!existsSync(this.filePath)) {
      return { granted: [], revoked: [] };
    }
    try {
      const parsed = fileSchema.safeParse(JSON.parse(readFileSync(this.filePath, 'utf-8')));
      return parsed.success ? parsed.data : { granted: [], revoked: [] };
    } catch {
      return { granted: [], revoked: [] };
    }
  }

  private save(): void {
    try {
      writeFileSync(this.filePath, JSON.stringify({ granted: this.granted, revoked: this.revoked }, null, 2), 'utf-8');
    } catch (error) {
      console.error('Site permissions could not be saved', error);
    }
  }
}
