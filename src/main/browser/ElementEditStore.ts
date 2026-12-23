// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-12

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { notifyAnnotationsChanged } from './annotationChanges';

/** The most style properties one element keeps; far more than the style panel offers, so only a bad file meets it. */
const MAX_STYLES = 80;

/**
 * One element's edits, as a page's preload reports them (`src/preload/tabElementEdits.ts`). The element is found again
 * on a fresh load by `key` (its path through the page) and checked by `tag` and `fingerprint` (its original text, or
 * for an element without any, its `src` or `href`), so an edit is never put on some other element the page has moved
 * into its place.
 */
export const elementEditSchema = z.object({
  key: z.string().min(1).max(2000),
  tag: z.string().min(1).max(64),
  fingerprint: z.string().max(200),
  hidden: z.boolean(),
  styles: z
    .record(
      // A property name as CSS spells one (custom properties included), never anything that could end a declaration.
      z.string().regex(/^-{0,2}[a-z][a-z0-9-]*$/).max(64),
      z.string().max(500),
    )
    .refine((styles) => Object.keys(styles).length <= MAX_STYLES),
  text: z.string().max(20000).nullable(),
});

export type ElementEdit = z.infer<typeof elementEditSchema>;

const storedElementEditSchema = elementEditSchema.extend({
  url: z.string().min(1),
  updatedAt: z.number(),
});

type StoredElementEdit = z.infer<typeof storedElementEditSchema>;

/**
 * Persists the Element Selector's edits (hidden elements, changed styles, changed text) as JSON in the app's user-data
 * directory, keyed by the page's exact URL, as the other page marks are (`TextBoxStore`). One entry per element: each
 * edit to it replaces the entry. Loaded once; writes are debounced.
 */
export class ElementEditStore {
  private edits: StoredElementEdit[];
  private timer: ReturnType<typeof setTimeout> | null = null;

  private static readonly SAVE_DEBOUNCE_MS = 400;

  /** @param filePath Where to read and write the edits' JSON file. */
  public constructor(private readonly filePath: string) {
    this.edits = this.load();
  }

  /** @returns Every element's edits on a page, oldest first. */
  public listFor(url: string): readonly ElementEdit[] {
    return this.edits.filter((edit) => edit.url === url).map(({ url: _url, updatedAt: _at, ...edit }) => edit);
  }

  /**
   * Saves an element's edits, replacing what it had.
   * @param url The page.
   * @param edit The element's edits as they now stand.
   */
  public put(url: string, edit: ElementEdit): void {
    const stored: StoredElementEdit = { ...edit, url, updatedAt: Date.now() };
    const index = this.edits.findIndex((existing) => existing.url === url && existing.key === edit.key);
    this.edits = index === -1 ? [...this.edits, stored] : this.edits.map((existing, i) => (i === index ? stored : existing));
    this.scheduleSave();
  }

  /** Forgets one element's edits on a page (it's back as the page made it). */
  public remove(url: string, key: string): void {
    this.edits = this.edits.filter((edit) => !(edit.url === url && edit.key === key));
    this.scheduleSave();
  }

  /** Forgets every element edit on a page ("Revert Annotations"). */
  public removeAllFor(url: string): void {
    this.edits = this.edits.filter((edit) => edit.url !== url);
    this.scheduleSave();
  }

  /** Writes any pending change to disk now — call on quit so the last edit isn't lost. */
  public flush(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.persist();
    }
  }

  private scheduleSave(): void {
    // Revert's enabled state depends on whether a page has marks; edits count as marks.
    notifyAnnotationsChanged();
    if (this.timer !== null) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => this.persist(), ElementEditStore.SAVE_DEBOUNCE_MS);
  }

  /** @returns The edits on disk; entries that don't parse are dropped one by one rather than losing the file. */
  private load(): StoredElementEdit[] {
    if (!existsSync(this.filePath)) {
      return [];
    }
    try {
      const raw: unknown = JSON.parse(readFileSync(this.filePath, 'utf-8'));
      if (!Array.isArray(raw)) {
        return [];
      }
      return raw.flatMap((entry) => {
        const parsed = storedElementEditSchema.safeParse(entry);
        return parsed.success ? [parsed.data] : [];
      });
    } catch {
      return [];
    }
  }

  private persist(): void {
    this.timer = null;
    writeFileSync(this.filePath, JSON.stringify(this.edits, null, 2), 'utf-8');
  }
}
