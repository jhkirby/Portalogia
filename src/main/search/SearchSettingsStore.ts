// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-09

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import type { SearchEngine } from '@shared/search';

/** Shape validated on every read — the file is untrusted input. */
const settingsFileSchema = z.object({ engine: z.enum(['portalogia', 'google']) });

/**
 * The toolbar's Google button: whether Search mode's text goes to Google instead of the results page. Kept in
 * `search-settings.json` so it survives a restart. Portalogia's own page by default.
 */
export class SearchSettingsStore {
  private engine: SearchEngine;

  /** @param filePath Where to keep it, or `null` to keep it in memory only (tests). */
  public constructor(private readonly filePath: string | null) {
    this.engine = this.load();
  }

  private load(): SearchEngine {
    if (this.filePath === null || !existsSync(this.filePath)) {
      return 'portalogia';
    }
    try {
      const parsed = settingsFileSchema.safeParse(JSON.parse(readFileSync(this.filePath, 'utf8')));
      return parsed.success ? parsed.data.engine : 'portalogia';
    } catch {
      return 'portalogia';
    }
  }

  /** Where Search mode's text goes. */
  public getEngine(): SearchEngine {
    return this.engine;
  }

  /**
   * Changes where Search mode's text goes.
   * @param engine The new choice.
   * @returns Whether it changed.
   */
  public setEngine(engine: SearchEngine): boolean {
    if (engine === this.engine) {
      return false;
    }
    this.engine = engine;
    if (this.filePath !== null) {
      try {
        writeFileSync(this.filePath, JSON.stringify({ engine }), 'utf8');
      } catch {
        // Only means the choice is forgotten at the next launch.
      }
    }
    return true;
  }
}
