// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { BrowserWindow, ipcMain } from 'electron';
import { z } from 'zod';
import { IpcChannel, type IpcResult } from '@shared/ipc-contract';
import { SETTINGS_CATEGORIES, type Settings, type SettingsCategory } from '@shared/settings';
import type { SettingsStore } from '../settings/SettingsStore';
import { isChromeSender } from './senderGuards';

const categorySchema = z.enum(SETTINGS_CATEGORIES as [SettingsCategory, ...SettingsCategory[]]);
const setRequestSchema = z.object({ category: categorySchema, patch: z.unknown() });
const resetRequestSchema = z.object({ target: z.union([categorySchema, z.literal('all')]) });

/**
 * Wires the Settings popup to the one `SettingsStore`. Only a window's own chrome page may read or change settings: a
 * web page can't switch off its own ad blocking or read which sites are listed. Every change, from any window, is sent
 * to every chrome window, so two windows never disagree.
 * Call this exactly once for the app's lifetime.
 * @param store The settings.
 * @param extraListeners Other pages that follow the settings (overlays with a preload of their own), sent the same
 *   broadcast.
 */
export function registerSettingsIpc(store: SettingsStore, extraListeners: () => readonly Electron.WebContents[] = () => []): void {
  ipcMain.handle(IpcChannel.SettingsGet, (event): Settings | null => (isChromeSender(event) ? store.get() : null));
  ipcMain.handle(IpcChannel.SettingsSet, (event, raw: unknown): IpcResult<Settings> => {
    const parsed = setRequestSchema.safeParse(raw);
    if (!parsed.success || !isChromeSender(event)) {
      return { ok: false, code: 'INVALID_REQUEST', message: 'That setting could not be changed' };
    }
    const error = store.set(parsed.data.category, parsed.data.patch);
    return error === null ? { ok: true, data: store.get() } : { ok: false, code: 'INVALID_SETTING', message: error };
  });
  ipcMain.handle(IpcChannel.SettingsReset, (event, raw: unknown): IpcResult<Settings> => {
    const parsed = resetRequestSchema.safeParse(raw);
    if (!parsed.success || !isChromeSender(event)) {
      return { ok: false, code: 'INVALID_REQUEST', message: 'The settings could not be reset' };
    }
    store.reset(parsed.data.target);
    return { ok: true, data: store.get() };
  });
  ipcMain.on(IpcChannel.SettingsMigrated, (event) => {
    if (isChromeSender(event)) {
      store.markMigrated();
    }
  });
  store.onChange((settings) => {
    const targets = [
      ...BrowserWindow.getAllWindows().map((window) => window.webContents),
      ...extraListeners(),
    ];
    for (const contents of targets) {
      if (!contents.isDestroyed()) {
        contents.send(IpcChannel.SettingsChanged, settings);
      }
    }
  });
}
