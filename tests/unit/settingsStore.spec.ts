// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { SettingsStore } from '../../src/main/settings/SettingsStore';
import { BUILTIN_THEME_ID, defaultSettings } from '../../src/shared/settings';
import { isDarkEnough, isLightEnough } from '../../src/shared/color';

// The Settings popup's store: defaults, checking each change, and a file that can't be trusted.

let dir: string;
let file: string;

test.beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'portalogia-settings-'));
  file = join(dir, 'settings.json');
});

test.afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

test('a missing file gives every default', () => {
  const store = new SettingsStore(file);
  expect(store.get()).toEqual(defaultSettings());
  expect(store.get().layout.maxTabsPerWorkspace).toBe(7);
  expect(store.get().color.activeThemeId).toBe(BUILTIN_THEME_ID);
});

test('a file that is not JSON gives the defaults and is kept aside, not written over', () => {
  writeFileSync(file, '{ not json');
  const store = new SettingsStore(file);
  expect(store.get()).toEqual(defaultSettings());
  expect(readFileSync(`${file}.bad`, 'utf8')).toBe('{ not json');
});

test('one category that does not read falls back alone; the others are kept', () => {
  writeFileSync(file, JSON.stringify({ layout: { maxTabsPerWorkspace: 0 }, general: { newTabOpens: 'blank' } }));
  const store = new SettingsStore(file);
  expect(store.get().layout.maxTabsPerWorkspace).toBe(7);
  expect(store.get().general.newTabOpens).toBe('blank');
});

test('unknown fields in the file are dropped', () => {
  writeFileSync(file, JSON.stringify({ general: { newTabOpens: 'blank', made: 'up' }, other: 1 }));
  const settings = new SettingsStore(file).get() as unknown as Record<string, Record<string, unknown>>;
  expect(settings['other']).toBeUndefined();
  expect(settings['general']?.['made']).toBeUndefined();
});

test('a change is checked against its category: bad values and unknown fields are refused', () => {
  const store = new SettingsStore(null);
  expect(store.set('layout', { maxTabsPerWorkspace: 0 })).not.toBeNull();
  expect(store.set('layout', { maxTabsPerWorkspace: 51 })).not.toBeNull();
  expect(store.set('layout', { made: 'up' })).toMatch(/no setting "made"/);
  expect(store.set('layout', 'not an object')).not.toBeNull();
  expect(store.set('general', { homePage: 'javascript:alert(1)' })).not.toBeNull();
  expect(store.set('layout', { maxTabsPerWorkspace: 3 })).toBeNull();
  expect(store.get().layout.maxTabsPerWorkspace).toBe(3);
});

test('a theme background outside its lightness limit is refused', () => {
  const store = new SettingsStore(null);
  const [builtin] = store.get().color.themes;
  if (!builtin) {
    throw new Error('no built-in theme');
  }
  const grey = { r: 128, g: 128, b: 128 };
  expect(store.set('color', { themes: [{ ...builtin, light: grey }] })).toMatch(/85%/);
  expect(store.set('color', { themes: [{ ...builtin, dark: grey }] })).toMatch(/20%/);
  expect(isLightEnough({ r: 217, g: 217, b: 217 })).toBe(true); // 85%
  expect(isLightEnough({ r: 214, g: 214, b: 214 })).toBe(false); // 84%
  expect(isDarkEnough({ r: 51, g: 51, b: 51 })).toBe(true); // 20%
  expect(isDarkEnough({ r: 54, g: 54, b: 54 })).toBe(false); // 21%
});

test('the built-in theme cannot be removed, and the theme in use must exist', () => {
  const store = new SettingsStore(null);
  const [builtin] = store.get().color.themes;
  if (!builtin) {
    throw new Error('no built-in theme');
  }
  const other = { ...builtin, id: 'mine', name: 'Mine' };
  expect(store.set('color', { themes: [other], activeThemeId: 'mine' })).toMatch(/built-in/);
  expect(store.set('color', { activeThemeId: 'missing' })).toMatch(/must exist/);
  expect(store.set('color', { themes: [builtin, other], activeThemeId: 'mine' })).toBeNull();
});

test('reset puts one category back, or everything', () => {
  const store = new SettingsStore(null);
  store.set('layout', { maxTabsPerWorkspace: 3 });
  store.set('general', { newTabOpens: 'blank' });
  store.reset('layout');
  expect(store.get().layout.maxTabsPerWorkspace).toBe(7);
  expect(store.get().general.newTabOpens).toBe('blank');
  store.markMigrated();
  store.reset('all');
  expect(store.get().general.newTabOpens).toBe('home');
  expect(store.get().migrated).toBe(true);
});

test('listeners hear each change with the category it was in', () => {
  const store = new SettingsStore(null);
  const heard: string[][] = [];
  const stop = store.onChange((_settings, changed) => heard.push([...changed]));
  store.set('privacy', { doNotTrack: true });
  store.set('privacy', { doNotTrack: 'yes' });
  stop();
  store.set('privacy', { doNotTrack: false });
  expect(heard).toEqual([['privacy']]);
});

test('changes are written once, together, and survive a restart', async () => {
  const store = new SettingsStore(file);
  store.set('layout', { maxTabsPerWorkspace: 4 });
  store.set('layout', { newTabPosition: 'next' });
  expect(existsSync(file)).toBe(false);
  store.flush();
  expect(existsSync(`${file}.tmp`)).toBe(false);
  const again = new SettingsStore(file);
  expect(again.get().layout).toMatchObject({ maxTabsPerWorkspace: 4, newTabPosition: 'next' });
});
