// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import {
  applyPatch,
  CATEGORY_SCHEMAS,
  defaultCategory,
  SETTINGS_CATEGORIES,
  SETTINGS_VERSION,
  defaultSettings,
  settingsSchema,
  type Settings,
  type SettingsCategory,
} from '@shared/settings';

/** Called with the whole set after every change. */
export type SettingsListener = (settings: Settings, changed: readonly SettingsCategory[]) => void;

/**
 * Keeps the Settings popup's settings (`@shared/settings`) in `settings.json` in the profile. Read once and kept in
 * memory; every change is checked against its category's schema before it's kept, and written shortly after (several
 * changes in a row, as a slider drags, make one write). The file is untrusted input: one that can't be read gives the
 * defaults, and is moved aside to `settings.json.bad` rather than written over, so nothing in it is lost for good.
 */
export class SettingsStore {
  private settings: Settings;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly listeners = new Set<SettingsListener>();

  private static readonly SAVE_DEBOUNCE_MS = 300;

  /** @param filePath Where to keep the file, or `null` to keep everything in memory (tests). */
  public constructor(private readonly filePath: string | null) {
    this.settings = this.load();
  }

  /** @returns Every setting, as it is now. */
  public get(): Settings {
    return this.settings;
  }

  /**
   * Changes some of one category's settings.
   * @param category Which category.
   * @param patch The fields to change (untrusted: checked here).
   * @returns `null` once changed, or why it was refused.
   */
  public set(category: SettingsCategory, patch: unknown): string | null {
    const result = applyPatch(this.settings, category, patch);
    if (!result.ok) {
      return result.error;
    }
    this.commit(result.settings, [category]);
    return null;
  }

  /**
   * Puts one category, or everything, back to the defaults. The popup asks for RESET first.
   * @param target A category, or `'all'`.
   */
  public reset(target: SettingsCategory | 'all'): void {
    if (target === 'all') {
      // Kept: that the old values were moved in already, so they aren't moved in again over the reset.
      this.commit({ ...defaultSettings(), migrated: this.settings.migrated }, [
        'general',
        'security',
        'privacy',
        'color',
        'layout',
        'keybindings',
      ]);
      return;
    }
    this.commit({ ...this.settings, [target]: defaultCategory(target) } as Settings, [target]);
  }

  /**
   * Replaces every setting with an imported file's (General → Import settings). The file is checked whole against
   * the schema first, so one that isn't a Portalogia settings file changes nothing. Passwords and secrets are never
   * in it.
   * @param raw The parsed JSON.
   * @returns `null` once imported, or why it wasn't.
   */
  public importAll(raw: unknown): string | null {
    const parsed = settingsSchema.safeParse(raw);
    if (!parsed.success) {
      return 'That file is not a Portalogia settings file';
    }
    const imported = parsed.data;
    // A theme in use that the file doesn't have falls back to its first theme.
    const color = imported.color.themes.some((theme) => theme.id === imported.color.activeThemeId)
      ? imported.color
      : { ...imported.color, activeThemeId: imported.color.themes[0]!.id };
    this.commit({ ...imported, color, version: SETTINGS_VERSION, migrated: this.settings.migrated }, [
      'general',
      'security',
      'privacy',
      'color',
      'layout',
      'keybindings',
    ]);
    return null;
  }

  /** Records that the renderer's old `localStorage` values were moved in. */
  public markMigrated(): void {
    if (!this.settings.migrated) {
      this.commit({ ...this.settings, migrated: true }, []);
    }
  }

  /**
   * @param listener Called after every change.
   * @returns A function that stops it.
   */
  public onChange(listener: SettingsListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Writes a pending change now: call before the app quits. */
  public flush(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
      this.save();
    }
  }

  private commit(next: Settings, changed: readonly SettingsCategory[]): void {
    this.settings = next;
    this.scheduleSave();
    for (const listener of this.listeners) {
      listener(next, changed);
    }
  }

  private scheduleSave(): void {
    if (this.filePath === null) {
      return;
    }
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      this.save();
    }, SettingsStore.SAVE_DEBOUNCE_MS);
  }

  private save(): void {
    if (this.filePath === null) {
      return;
    }
    try {
      const temporary = `${this.filePath}.tmp`;
      writeFileSync(temporary, JSON.stringify(this.settings, null, 2), { encoding: 'utf8', mode: 0o600 });
      renameSync(temporary, this.filePath);
    } catch (error) {
      console.error('[SettingsStore] could not save settings:', error);
    }
  }

  private load(): Settings {
    if (this.filePath === null || !existsSync(this.filePath)) {
      return defaultSettings();
    }
    try {
      const raw: unknown = JSON.parse(readFileSync(this.filePath, 'utf8'));
      if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        throw new Error('settings.json is not an object');
      }
      // One category that doesn't read (a value from a newer version, a hand edit) falls back on its own: the rest
      // are kept.
      const fields = raw as Record<string, unknown>;
      const repaired: Record<string, unknown> = { ...fields };
      for (const category of SETTINGS_CATEGORIES) {
        if (!CATEGORY_SCHEMAS[category].safeParse(fields[category] ?? {}).success) {
          console.warn(`[SettingsStore] the ${category} settings could not be read; using their defaults`);
          repaired[category] = {};
        }
      }
      const parsed = settingsSchema.safeParse(repaired);
      return parsed.success ? parsed.data : defaultSettings();
    } catch (error) {
      console.error('[SettingsStore] could not read settings; using the defaults:', error);
      try {
        renameSync(this.filePath, `${this.filePath}.bad`);
      } catch {
        // Left where it is: only the next save then replaces it.
      }
      return defaultSettings();
    }
  }
}
