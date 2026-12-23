// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, dialog, ipcMain } from 'electron';
import { IpcChannel, type IpcResult } from '@shared/ipc-contract';
import type { KeyOverrides } from '@shared/keybindings';
import { keybindingsSchema } from '@shared/settings';
import { setKeyRecording } from '../browser/KeyBindings';
import { chromeWindowOf } from '../ipc/senderGuards';
import type { SettingsStore } from './SettingsStore';

/** A keys file is a few kilobytes; anything far past that isn't one. */
const MAX_KEYS_FILE_BYTES = 256 * 1024;

/** What an exported keys file holds, so an import can tell one from any other JSON. */
interface KeysFile {
  readonly portalogiaKeybindings: 1;
  readonly overrides: KeyOverrides;
}

/**
 * The Keybindings category's requests that aren't a setting's value: export and import of the user's keys, and
 * standing aside while a key is recorded. Only a window's own chrome may ask.
 * Call this exactly once for the app's lifetime.
 * @param store The settings.
 * @param onRecording Takes the menu down while a key is recorded, and puts it back.
 */
export function registerKeybindingsSettingsIpc(
  store: SettingsStore,
  onRecording: (on: boolean) => void,
): void {
  ipcMain.handle(IpcChannel.SettingsKeysExport, async (event): Promise<IpcResult<string | null>> => {
    const window = chromeWindowOf(event.sender);
    if (!window) {
      return { ok: false, code: 'INVALID_REQUEST', message: 'The shortcuts could not be exported' };
    }
    const result = await dialog.showSaveDialog(window, {
      title: 'Export shortcuts',
      defaultPath: join(app.getPath('documents'), 'portalogia-shortcuts.json'),
      filters: [{ name: 'Shortcuts', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) {
      return { ok: true, data: null };
    }
    const file: KeysFile = { portalogiaKeybindings: 1, overrides: store.get().keybindings.overrides };
    try {
      writeFileSync(result.filePath, `${JSON.stringify(file, null, 2)}\n`, 'utf-8');
      return { ok: true, data: result.filePath };
    } catch {
      return { ok: false, code: 'WRITE_FAILED', message: 'The file could not be written' };
    }
  });

  ipcMain.handle(IpcChannel.SettingsKeysImport, async (event): Promise<IpcResult<string | null>> => {
    const window = chromeWindowOf(event.sender);
    if (!window) {
      return { ok: false, code: 'INVALID_REQUEST', message: 'The shortcuts could not be imported' };
    }
    const result = await dialog.showOpenDialog(window, {
      title: 'Import shortcuts',
      properties: ['openFile'],
      filters: [{ name: 'Shortcuts', extensions: ['json'] }],
    });
    const path = result.canceled ? undefined : result.filePaths[0];
    if (!path) {
      return { ok: true, data: null };
    }
    const refused = {
      ok: false,
      code: 'INVALID_SETTING',
      message: 'That file is not a Portalogia shortcuts file',
    } as const;
    try {
      const text = readFileSync(path, 'utf-8');
      if (text.length > MAX_KEYS_FILE_BYTES) {
        return refused;
      }
      const parsed: unknown = JSON.parse(text);
      if (typeof parsed !== 'object' || parsed === null || (parsed as Partial<KeysFile>).portalogiaKeybindings !== 1) {
        return refused;
      }
      const checked = keybindingsSchema.safeParse({ overrides: (parsed as Partial<KeysFile>).overrides });
      if (!checked.success) {
        return refused;
      }
      const error = store.set('keybindings', checked.data);
      return error === null ? { ok: true, data: path } : { ok: false, code: 'INVALID_SETTING', message: error };
    } catch {
      return refused;
    }
  });

  ipcMain.on(IpcChannel.SettingsKeyRecording, (event, on: unknown) => {
    if (!chromeWindowOf(event.sender)) {
      return;
    }
    const recording = on === true;
    setKeyRecording(recording);
    onRecording(recording);
  });
}
