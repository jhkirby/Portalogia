// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import type { ComponentType } from 'react';
import type { SettingsCategory } from '@shared/settings';
import { ColorSettings } from './categories/ColorSettings';
import { GeneralSettings } from './categories/GeneralSettings';
import { PrivacySettings } from './categories/PrivacySettings';
import { LayoutSettings } from './categories/LayoutSettings';
import { KeybindingsSettings } from './categories/KeybindingsSettings';
import { COMMANDS } from '@shared/keybindings';
import { SecuritySettings } from './categories/SecuritySettings';
import { GeneralIcon, KeyboardIcon, LayoutIcon, LockIcon, PaletteIcon, ShieldIcon } from '../icons';

/** One setting as search finds it: the row it jumps to (`SettingRow`'s `id`), and its name as the row shows it. */
export interface SettingIndexEntry {
  readonly id: string;
  readonly label: string;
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
      { id: 'general.homePage', label: 'Home page' },
      { id: 'general.newTabOpens', label: 'New tab opens' },
      { id: 'general.search', label: 'Search engine' },
      { id: 'general.suggestions', label: 'Search suggestions' },
      { id: 'general.downloads', label: 'Download folder' },
      { id: 'general.spellcheck', label: 'Spellcheck' },
      { id: 'general.about', label: 'Portalogia' },
      { id: 'general.importExport', label: 'Import and export settings' },
      { id: 'general.resetAll', label: 'Reset all settings' },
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
      { id: 'security.lockNow', label: 'Lock now' },
      { id: 'security.appLogin', label: 'Ask for the password at start' },
      { id: 'security.appIdleLock', label: 'Lock the app when idle' },
      { id: 'security.secretsLock', label: 'Lock secrets when idle' },
      { id: 'security.lockOnOsLock', label: 'Lock when Windows locks' },
      { id: 'security.lockLastTab', label: 'Lock when the last Secrets tab closes' },
      { id: 'security.autofillDefault', label: 'Autofill in new tabs' },
      { id: 'security.autofillMode', label: 'When to fill' },
      { id: 'security.clipboardClear', label: 'Clear copied secrets after' },
      { id: 'security.codeBlocks', label: 'Run code blocks' },
      { id: 'security.codeApprovals', label: 'Reset code block approvals' },
      { id: 'security.httpMarking', label: 'Mark plain http pages' },
    ],
  },
  {
    id: 'privacy',
    title: 'Privacy',
    description: 'Tracking, ad blocking, cookies and the weather.',
    Icon: ShieldIcon,
    Content: PrivacySettings,
    rows: [
      { id: 'privacy.adBlock', label: 'Block ads' },
      { id: 'privacy.adBlockRefresh', label: 'Filter lists' },
      { id: 'privacy.adBlockListRefresh', label: 'Refresh the lists while the app runs' },
      { id: 'privacy.doNotTrack', label: 'Send Do Not Track' },
      { id: 'privacy.globalPrivacyControl', label: 'Send Global Privacy Control' },
      { id: 'privacy.stripTracking', label: 'Remove tracking from addresses' },
      { id: 'privacy.weather', label: 'Show the weather' },
      { id: 'privacy.weatherCities', label: 'City' },
      { id: 'privacy.weatherUnit', label: 'Default unit' },
      { id: 'privacy.weatherRotate', label: 'Rotate units' },
      { id: 'privacy.clearData', label: 'Clear browsing data' },
      { id: 'privacy.thirdPartyCookies', label: 'Block third-party cookies' },
      { id: 'privacy.permissions', label: 'Allowed sites' },
    ],
  },
  {
    id: 'color',
    title: 'Color',
    description: 'Themes, light and dark, and the moving backgrounds.',
    Icon: PaletteIcon,
    Content: ColorSettings,
    rows: [
      { id: 'color.themes', label: 'Themes' },
      { id: 'color.primary', label: 'Primary' },
      { id: 'color.light', label: 'Light Background' },
      { id: 'color.dark', label: 'Dark Background' },
      { id: 'color.mode', label: 'Light or dark' },
      { id: 'color.backgrounds', label: 'Moving backgrounds' },
      { id: 'color.backgroundSpeed', label: 'Speed' },
    ],
  },
  {
    id: 'layout',
    title: 'Layout',
    description: 'Sidebars, tabs, the toolbar and the status bar.',
    Icon: LayoutIcon,
    Content: LayoutSettings,
    rows: [
      { id: 'layout.sidebars', label: 'Swap sidebars' },
      { id: 'layout.maxTabs', label: 'Tabs per workspace' },
      { id: 'layout.newTabPosition', label: 'New tabs open' },
      { id: 'layout.toolbar', label: 'Toolbar buttons' },
      { id: 'layout.status.clock', label: 'Show clock' },
      { id: 'layout.status.weather', label: 'Show weather' },
      { id: 'layout.status.sound', label: 'Show sound' },
      { id: 'layout.status.wifi', label: 'Show Wi-Fi' },
      { id: 'layout.status.bluetooth', label: 'Show bluetooth' },
      { id: 'layout.status.battery', label: 'Show battery' },
      { id: 'layout.status.pageStats', label: 'Show page stats' },
      { id: 'layout.clock24h', label: 'Clock' },
      { id: 'layout.clockSeconds', label: 'Show seconds' },
    ],
  },
  {
    id: 'keybindings',
    title: 'Keybindings',
    description: 'Every keyboard shortcut, and the keys you chose instead.',
    Icon: KeyboardIcon,
    Content: KeybindingsSettings,
    rows: [
      // Every command, so the popup's search finds a shortcut by its name.
      ...COMMANDS.map((command) => ({
        id: `keybindings.${command.id}`,
        label: command.label,
      })),
      { id: 'keybindings.importExport', label: 'Import and export shortcuts' },
    ],
  },
];

/** A row found by search, with the category it's in. */
export interface SettingSearchResult extends SettingIndexEntry {
  readonly category: SettingsCategoryInfo;
}

/**
 * The rows matching what's typed: each word must appear in the row's label, as the row shows it.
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
      const haystack = row.label.toLowerCase();
      if (words.every((word) => haystack.includes(word))) {
        results.push({ ...row, category });
      }
    }
  }
  return results.slice(0, 30);
}
