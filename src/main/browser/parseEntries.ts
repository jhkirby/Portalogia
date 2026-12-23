// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-17

import type { z } from 'zod';

/**
 * Reads a saved list one entry at a time: an entry that doesn't fit its schema is dropped, and the rest are kept.
 * Parsing the list as a whole lost every entry to one bad one, and the next save then wrote the empty list back.
 * @param entrySchema The schema of one entry.
 * @param raw The file's parsed JSON.
 * @returns The entries that fit; none if the file isn't a list.
 */
export function parseEntries<T extends z.ZodTypeAny>(entrySchema: T, raw: unknown): z.output<T>[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const entries: z.output<T>[] = [];
  for (const item of raw as unknown[]) {
    const parsed = entrySchema.safeParse(item);
    if (parsed.success) {
      entries.push(parsed.data as z.output<T>);
    }
  }
  return entries;
}
