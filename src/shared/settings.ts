// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { z } from 'zod';
import { BUILTIN_DARK, BUILTIN_LIGHT, BUILTIN_PRIMARY, isDarkEnough, isLightEnough } from './color';
import { MAX_TABS_PER_WORKSPACE, SEARCH_SUGGESTIONS_LIMIT } from './constants';

/**
 * Every setting the Settings popup changes, kept by main in `settings.json` (`SettingsStore`). One object per
 * category, every field with a default, so a file from an older version (or none at all) still reads as a whole set.
 * Nothing secret is ever kept here: the password, the secrets and the Brave key stay in their own encrypted stores.
 */

/** Bumped when a field changes meaning, so `SettingsStore` can move an older file over. */
export const SETTINGS_VERSION = 1;

const rgb = z.object({
  r: z.number().int().min(0).max(255),
  g: z.number().int().min(0).max(255),
  b: z.number().int().min(0).max(255),
});

const httpAddress = z
  .string()
  .max(2048)
  .refine((text) => /^https?:\/\/[^\s]+$/i.test(text), 'An address starting with http:// or https://');

/** Minutes before something locks again; `0` means never. */
const lockMinutes = z.union([z.literal(0), z.literal(5), z.literal(15), z.literal(30), z.literal(60)]);

/** How many address-bar suggestions show at most. `SEARCH_SUGGESTIONS_LIMIT` (today's) is "all of them". */
export const SUGGESTION_COUNTS = [5, 10, 20, SEARCH_SUGGESTIONS_LIMIT] as const;

/** The highest tab limit the Layout category offers. */
export const MAX_TAB_LIMIT = 50;

/** The toolbar buttons the Layout category can hide and reorder, in today's order. */
export const TOOLBAR_BUTTONS = ['google', 'split', 'duplicate', 'move', 'searchTabs', 'find', 'zoom'] as const;
export type ToolbarButtonId = (typeof TOOLBAR_BUTTONS)[number];

/** The status bar's items the Layout category can hide. */
export const STATUS_ITEMS = ['clock', 'weather', 'sound', 'wifi', 'bluetooth', 'battery', 'pageStats'] as const;
export type StatusItemId = (typeof STATUS_ITEMS)[number];

/** The built-in theme's id: always there, never deleted. */
export const BUILTIN_THEME_ID = 'builtin';

export { BUILTIN_DARK, BUILTIN_LIGHT, BUILTIN_PRIMARY } from './color';

export const themeSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(40),
  primary: rgb,
  light: rgb.refine(isLightEnough, 'A light background needs a lightness of at least 85%'),
  dark: rgb.refine(isDarkEnough, 'A dark background needs a lightness of at most 20%'),
});
export type Theme = z.infer<typeof themeSchema>;

const builtinTheme: Theme = {
  id: BUILTIN_THEME_ID,
  name: 'Portalogia',
  primary: BUILTIN_PRIMARY,
  light: BUILTIN_LIGHT,
  dark: BUILTIN_DARK,
};

export const generalSchema = z.object({
  /** `'builtin'` for `portalogia://home`, or an address of the user's own. */
  homePage: z.union([z.literal('builtin'), httpAddress]).default('builtin'),
  newTabOpens: z.enum(['home', 'blank', 'address']).default('home'),
  suggestionsEnabled: z.boolean().default(true),
  suggestionsCount: z
    .number()
    .int()
    .refine((n) => (SUGGESTION_COUNTS as readonly number[]).includes(n))
    .default(SEARCH_SUGGESTIONS_LIMIT),
  /** `null`: Electron's own save dialog decides, as today. */
  downloadFolder: z.string().max(1024).nullable().default(null),
  downloadAskEach: z.boolean().default(true),
  downloadOpenFolder: z.boolean().default(false),
  spellcheck: z.boolean().default(true),
  spellcheckLanguages: z.array(z.string().min(2).max(16)).max(8).default([]),
  /** The category the popup opened on last. */
  lastCategory: z.string().max(32).default('general'),
});

export const securitySchema = z.object({
  /** Ask for the password at every start (the login screen). */
  appLogin: z.boolean().default(false),
  /** With app login on: cover the windows after this long idle. */
  appIdleLockMinutes: lockMinutes.default(0),
  secretsLockMinutes: lockMinutes.default(15),
  lockOnOsLock: z.boolean().default(true),
  lockWhenLastSecretsTabCloses: z.boolean().default(false),
  /** Whether a new browser tab starts with autofill on (today: on). */
  autofillDefault: z.boolean().default(true),
  /** `'focus'`: fill when a box is clicked or tabbed into (today). `'load'`: as soon as the page is ready. */
  autofillMode: z.enum(['focus', 'load']).default('focus'),
  /** How long a copied secret stays on the clipboard. */
  clipboardClearSeconds: z.number().int().min(5).max(300).default(45),
  codeBlocksEnabled: z.boolean().default(true),
  /** How a plain `http:` page is marked in the address bar (SEC-015). */
  httpMarking: z.enum(['icon', 'text', 'full']).default('icon'),
});

const city = z.object({
  name: z.string().min(1).max(120),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
export type WeatherCity = z.infer<typeof city>;

export const privacySchema = z.object({
  // Both on, as the app has always sent them.
  doNotTrack: z.boolean().default(true),
  globalPrivacyControl: z.boolean().default(true),
  stripTracking: z.boolean().default(true),
  /** Whether the ad block lists refresh while the app runs (the shipped engine is used either way). */
  adBlockListRefresh: z.boolean().default(true),
  /** SEC-024: no location is looked up, by IP or otherwise, until this is turned on. */
  weatherEnabled: z.boolean().default(false),
  weatherCities: z.array(city).max(10).default([]),
  weatherUnit: z.enum(['C', 'F']).default('F'),
  /** Whether the temperature takes turns in its units (°F, °C, K), starting with `weatherUnit`, as it always has.
   *  The cities don't take turns: the first is shown. Off keeps `weatherUnit`. */
  weatherRotate: z.boolean().default(true),
  /** Seconds each turn shows. A value from before the switch (`0` meant no rotation) falls back to the default. */
  weatherRotateSeconds: z.number().int().min(5).max(600).catch(10).default(10),
  blockThirdPartyCookies: z.boolean().default(false),
});

export const colorSchema = z.object({
  themes: z.array(themeSchema).min(1).max(40).default([builtinTheme]),
  activeThemeId: z.string().min(1).max(64).default(BUILTIN_THEME_ID),
  /** Light or dark background of the theme in use (the toolbar's toggle and Ctrl+D). Dark by default; a profile that
   *  followed Windows (`null`, no longer offered) becomes dark. */
  mode: z.enum(['light', 'dark']).catch('dark').default('dark'),
  backgroundsEnabled: z.boolean().default(true),
  /** 0.25–2× the moving backgrounds' speed. */
  backgroundSpeed: z.number().min(0.25).max(2).default(1),
});

export const layoutSchema = z.object({
  sidebarsSwapped: z.boolean().default(false),
  maxTabsPerWorkspace: z.number().int().min(1).max(MAX_TAB_LIMIT).default(MAX_TABS_PER_WORKSPACE),
  newTabPosition: z.enum(['next', 'end']).default('end'),
  toolbarHidden: z.array(z.enum(TOOLBAR_BUTTONS)).default([]),
  toolbarOrder: z.array(z.enum(TOOLBAR_BUTTONS)).default([...TOOLBAR_BUTTONS]),
  bookmarksBar: z.enum(['always', 'never', 'home']).default('always'),
  statusHidden: z.array(z.enum(STATUS_ITEMS)).default([]),
  // 24-hour with seconds, as the titlebar clock has always shown it.
  clock24h: z.boolean().default(true),
  clockSeconds: z.boolean().default(true),
});

export const keybindingsSchema = z.object({
  /**
   * Only the shortcuts the user changed, by command id: the keys they chose (an empty list turns it off). A command
   * not listed follows its current default, so a default changed in a later version reaches it.
   */
  overrides: z.record(z.string().min(1).max(64), z.array(z.string().min(1).max(64)).max(2)).default({}),
});

export const settingsSchema = z.object({
  version: z.number().int().default(SETTINGS_VERSION),
  /** Whether the renderer's old `localStorage` theme and accent were moved in. */
  migrated: z.boolean().default(false),
  general: generalSchema.default({}),
  security: securitySchema.default({}),
  privacy: privacySchema.default({}),
  color: colorSchema.default({}),
  layout: layoutSchema.default({}),
  keybindings: keybindingsSchema.default({}),
});

export type Settings = z.infer<typeof settingsSchema>;
export type SettingsCategory = 'general' | 'security' | 'privacy' | 'color' | 'layout' | 'keybindings';
export const SETTINGS_CATEGORIES: readonly SettingsCategory[] = [
  'general',
  'security',
  'privacy',
  'color',
  'layout',
  'keybindings',
];

/** Each category's schema, for checking a change to it. */
export const CATEGORY_SCHEMAS = {
  general: generalSchema,
  security: securitySchema,
  privacy: privacySchema,
  color: colorSchema,
  layout: layoutSchema,
  keybindings: keybindingsSchema,
} as const;

/** A change to some of one category's fields. */
export type SettingsPatch<C extends SettingsCategory> = Partial<Settings[C]>;

/** @returns Every setting at its default. */
export function defaultSettings(): Settings {
  return settingsSchema.parse({});
}

/** @returns One category at its defaults. */
export function defaultCategory<C extends SettingsCategory>(category: C): Settings[C] {
  return CATEGORY_SCHEMAS[category].parse({}) as Settings[C];
}

/**
 * A category with a change applied, checked whole: a field that isn't the category's, or a value its schema refuses,
 * makes the change fail. The color category also keeps `activeThemeId` naming a theme that exists.
 * @param settings The current settings.
 * @param category Which category.
 * @param patch The fields to change.
 * @returns The new settings, or the reason the change was refused.
 */
export function applyPatch(
  settings: Settings,
  category: SettingsCategory,
  patch: unknown,
): { ok: true; settings: Settings } | { ok: false; error: string } {
  if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) {
    return { ok: false, error: 'A change must be an object' };
  }
  const schema = CATEGORY_SCHEMAS[category];
  const known = Object.keys(schema.shape);
  const unknown = Object.keys(patch).find((key) => !known.includes(key));
  if (unknown !== undefined) {
    return { ok: false, error: `${category} has no setting "${unknown}"` };
  }
  const parsed = schema.safeParse({ ...settings[category], ...patch });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'That value is not allowed' };
  }
  const next = { ...settings, [category]: parsed.data } as Settings;
  if (category === 'color') {
    const color = next.color;
    if (!color.themes.some((theme) => theme.id === BUILTIN_THEME_ID)) {
      return { ok: false, error: 'The built-in theme cannot be removed' };
    }
    if (!color.themes.some((theme) => theme.id === color.activeThemeId)) {
      return { ok: false, error: 'The theme in use must exist' };
    }
    if (new Set(color.themes.map((theme) => theme.id)).size !== color.themes.length) {
      return { ok: false, error: 'Two themes have the same id' };
    }
  }
  return { ok: true, settings: next };
}

/** @returns The theme in use (the built-in one if the id is somehow missing). */
export function activeTheme(settings: Settings): Theme {
  const { themes, activeThemeId } = settings.color;
  return themes.find((theme) => theme.id === activeThemeId) ?? themes[0] ?? builtinTheme;
}

/** @returns The built-in theme as it ships, for its reset. */
export function builtinThemeDefaults(): Theme {
  return { ...builtinTheme };
}
