// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import type { ComponentType } from 'react';
import type { SettingsCategory } from '@shared/settings';
import { GeneralSettings } from './categories/GeneralSettings';
import { SecuritySettings } from './categories/SecuritySettings';
import { GeneralIcon, KeyboardIcon, LayoutIcon, LockIcon, PaletteIcon, ShieldIcon } from '../icons';

/** One setting as search finds it: the row it jumps to (`SettingRow`'s `id`), its name, and other words for it. */
export interface SettingIndexEntry {
  readonly id: string;
  readonly label: string;
  /** Words someone might search for that aren't in the label. */
  readonly keywords?: string;
}

/** One category of the left panel. */
export interface SettingsCategoryInfo {
  readonly id: SettingsCategory;
  readonly title: string;
  /** One line under its title, in the content area. */
  readonly description: string;
  readonly Icon: ComponentType<{ size?: number }>;
  /** Its rows, for search (`SettingIndex`). */
  readonly rows: readonly SettingIndexEntry[];
  /** Its rows themselves; `null` until the category is built. */
  readonly Content: ComponentType | null;
}

/**
 * The categories, in the panel's order (settings.md, "Categories"). Each one's rows are listed here as well as drawn
 * by its own component, so search can find a row in a category that isn't open.
 */
export const SETTINGS_CATEGORY_LIST: readonly SettingsCategoryInfo[] = [
  {
    id: 'general',
    title: 'General',
    description: 'Home page, new tabs, search, downloads and spelling.',
    Icon: GeneralIcon,
    Content: GeneralSettings,
    rows: [
      { id: 'general.homePage', label: 'Home page', keywords: 'start page address' },
      { id: 'general.newTabOpens', label: 'New tab opens', keywords: 'blank address bar' },
      { id: 'general.search', label: 'Search engine', keywords: 'google brave results quota' },
      { id: 'general.suggestions', label: 'Search suggestions', keywords: 'address bar history' },
      { id: 'general.downloads', label: 'Downloads', keywords: 'folder save ask' },
      { id: 'general.spellcheck', label: 'Spellcheck', keywords: 'spelling language dictionary' },
      { id: 'general.about', label: 'About Portalogia', keywords: 'version update licences licenses' },
      { id: 'general.importExport', label: 'Import and export settings', keywords: 'backup json file' },
      { id: 'general.resetAll', label: 'Reset all settings', keywords: 'defaults' },
    ],
  },
  {
    id: 'security',
    title: 'Security',
    description: 'The password, locking, autofill and the clipboard.',
    Icon: LockIcon,
    Content: SecuritySettings,
    rows: [
      { id: 'security.changePassword', label: 'Change password' },
      { id: 'security.lockNow', label: 'Lock now', keywords: 'lock screen' },
      { id: 'security.appLogin', label: 'Ask for the password at start', keywords: 'login startup' },
      { id: 'security.appIdleLock', label: 'Lock the app when idle', keywords: 'away timeout minutes' },
      { id: 'security.secretsLock', label: 'Lock secrets when idle', keywords: 'timeout minutes passwords' },
      { id: 'security.lockOnOsLock', label: 'Lock when Windows locks', keywords: 'sleep computer' },
      { id: 'security.lockLastTab', label: 'Lock when the last Secrets tab closes' },
      { id: 'security.autofillDefault', label: 'Autofill in new tabs', keywords: 'fill passwords usernames' },
      { id: 'security.autofillMode', label: 'When to fill', keywords: 'autofill focus load' },
      { id: 'security.clipboardClear', label: 'Clear copied secrets after', keywords: 'clipboard seconds' },
      { id: 'security.codeBlocks', label: 'Run code blocks', keywords: 'markdown terminal' },
      { id: 'security.codeApprovals', label: 'Reset code block approvals', keywords: 'markdown trust' },
      { id: 'security.httpMarking', label: 'Mark plain http pages', keywords: 'insecure not secure address bar' },
    ],
  },
  {
    id: 'privacy',
    title: 'Privacy',
    description: 'Tracking, ad blocking, cookies and the weather.',
    Icon: ShieldIcon,
    Content: null,
    rows: [
      { id: 'privacy.doNotTrack', label: 'Send Do Not Track', keywords: 'dnt' },
      { id: 'privacy.globalPrivacyControl', label: 'Send Global Privacy Control', keywords: 'gpc' },
      { id: 'privacy.stripTracking', label: 'Remove tracking from addresses', keywords: 'utm parameters' },
      { id: 'privacy.adBlockRefresh', label: 'Refresh ad block lists', keywords: 'adblock filters' },
      { id: 'privacy.weather', label: 'Weather', keywords: 'location city temperature' },
      { id: 'privacy.thirdPartyCookies', label: 'Block third-party cookies' },
      { id: 'privacy.clearCookies', label: 'Clear cookies when the app closes', keywords: 'sites' },
    ],
  },
  {
    id: 'color',
    title: 'Color',
    description: 'Themes, light and dark, and the moving backgrounds.',
    Icon: PaletteIcon,
    Content: null,
    rows: [
      { id: 'color.themes', label: 'Themes', keywords: 'accent primary colour color' },
      { id: 'color.mode', label: 'Light or dark', keywords: 'theme mode' },
      { id: 'color.backgrounds', label: 'Moving backgrounds', keywords: 'animation speed metal fluid' },
    ],
  },
  {
    id: 'layout',
    title: 'Layout',
    description: 'Sidebars, tabs, the toolbar, bookmarks and the status bar.',
    Icon: LayoutIcon,
    Content: null,
    rows: [
      { id: 'layout.sidebarsSwapped', label: 'Swap the sidebars', keywords: 'left right' },
      { id: 'layout.maxTabs', label: 'Tabs per workspace', keywords: 'limit maximum' },
      { id: 'layout.newTabPosition', label: 'Where new tabs open', keywords: 'next end' },
      { id: 'layout.toolbar', label: 'Toolbar buttons', keywords: 'hide order zoom' },
      { id: 'layout.bookmarksBar', label: 'Bookmarks bar' },
      { id: 'layout.statusBar', label: 'Status bar items', keywords: 'battery wifi clock' },
      { id: 'layout.clock', label: 'Clock', keywords: '24-hour seconds time' },
    ],
  },
  {
    id: 'keybindings',
    title: 'Keybindings',
    description: 'Every keyboard shortcut, and the keys you chose instead.',
    Icon: KeyboardIcon,
    Content: null,
    rows: [
      { id: 'keybindings.list', label: 'Keyboard shortcuts', keywords: 'keys zoom tabs find' },
      { id: 'keybindings.reset', label: 'Reset every shortcut', keywords: 'defaults keys' },
    ],
  },
];

/** A row found by search, with the category it's in. */
export interface SettingSearchResult extends SettingIndexEntry {
  readonly category: SettingsCategoryInfo;
}

/**
 * The rows matching what's typed: each word must appear in the row's label, its other words or its category's title.
 * @returns In panel order, at most 30.
 */
export function searchSettings(query: string): SettingSearchResult[] {
  const words = query.toLowerCase().split(/\s+/u).filter(Boolean);
  if (words.length === 0) {
    return [];
  }
  const results: SettingSearchResult[] = [];
  for (const category of SETTINGS_CATEGORY_LIST) {
    for (const row of category.rows) {
      const haystack = `${row.label} ${row.keywords ?? ''} ${category.title}`.toLowerCase();
      if (words.every((word) => haystack.includes(word))) {
        results.push({ ...row, category });
      }
    }
  }
  return results.slice(0, 30);
}
