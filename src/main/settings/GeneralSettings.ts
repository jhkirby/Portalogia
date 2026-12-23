// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-22

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { app, dialog, ipcMain, session, shell, type DownloadItem, type Session } from 'electron';
import { z } from 'zod';
import { IpcChannel, type AboutInfo, type IpcResult } from '@shared/ipc-contract';
import type { Settings } from '@shared/settings';
import { chromeWindowOf } from '../ipc/senderGuards';
import type { SettingsStore } from './SettingsStore';

/** `build-info.json`, as `build.ps1` writes it next to the packaged app. Only read; every field optional. */
const buildInfoSchema = z
  .object({
    version: z.string().max(64).optional(),
    electron: z.string().max(64).optional(),
    signer: z.string().max(128).nullable().optional(),
    built: z.string().max(64).optional(),
  })
  .passthrough();

/** The most a settings file being imported may be: far more than any real one. */
const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

/**
 * Where the files `build.ps1` ships beside the executable are: next to it once packaged, the repository's own while
 * developing.
 * @param relative Its path under the repository (`license/THIRD_PARTY_NOTICES.txt`); packaged, only its name is used.
 */
function shippedFile(relative: string): string {
  return app.isPackaged ? join(dirname(process.execPath), basename(relative)) : join(app.getAppPath(), relative);
}

/** @returns What General → About shows. */
function aboutInfo(): AboutInfo {
  let built: string | null = null;
  let signed = false;
  try {
    const info = buildInfoSchema.parse(JSON.parse(readFileSync(shippedFile('build-info.json'), 'utf-8')));
    built = info.built ?? null;
    signed = typeof info.signer === 'string' && info.signer !== '';
  } catch {
    // A development run has no build-info.json: no build time to show.
  }
  return { version: app.getVersion(), electron: process.versions.electron ?? '', built, signed, packaged: app.isPackaged };
}

/**
 * A name in the folder that no file has yet: "report.pdf", then "report (1).pdf" and so on.
 * @param folder The folder.
 * @param name The name the site suggested.
 */
function uniquePath(folder: string, name: string): string {
  const extension = extname(name);
  const stem = name.slice(0, name.length - extension.length) || 'download';
  let candidate = join(folder, `${stem}${extension}`);
  for (let n = 1; existsSync(candidate) && n < 1000; n += 1) {
    candidate = join(folder, `${stem} (${n})${extension}`);
  }
  return candidate;
}

/**
 * General → Downloads: with "Ask where to save each file" off and a folder chosen, a download goes straight into that
 * folder under a name no file has; otherwise Electron's own save dialog asks, as before. "Open the folder when done"
 * shows the finished file in Explorer.
 * @param target The session whose downloads follow the settings.
 * @param settings The settings, read at each download.
 */
export function followDownloadSettings(target: Session, settings: () => Settings): void {
  target.on('will-download', (_event, item: DownloadItem) => {
    const general = settings().general;
    if (!general.downloadAskEach && general.downloadFolder && existsSync(general.downloadFolder)) {
      // The site's suggested name, with any folders it named taken off.
      item.setSavePath(uniquePath(general.downloadFolder, basename(item.getFilename()) || 'download'));
    }
    item.once('done', (_done, state) => {
      if (state === 'completed' && settings().general.downloadOpenFolder) {
        shell.showItemInFolder(item.getSavePath());
      }
    });
  });
}

/**
 * General → Spellcheck: on or off, and in which languages (Electron's defaults when none are chosen).
 * @param target The session whose text boxes are checked.
 * @param general General's settings.
 */
export function applySpellcheck(target: Session, general: Settings['general']): void {
  target.setSpellCheckerEnabled(general.spellcheck);
  const available = new Set(target.availableSpellCheckerLanguages);
  const languages = general.spellcheckLanguages.filter((language) => available.has(language));
  if (languages.length > 0) {
    target.setSpellCheckerLanguages(languages);
  }
}

/**
 * The General category's requests that aren't a setting's value: About, the downloads folder picker, Licences, and
 * importing or exporting the settings. Only a window's own chrome may ask.
 * Call this exactly once for the app's lifetime.
 * @param store The settings.
 */
export function registerGeneralSettingsIpc(store: SettingsStore): void {
  ipcMain.handle(IpcChannel.SettingsAbout, (event): AboutInfo | null =>
    chromeWindowOf(event.sender) ? aboutInfo() : null,
  );
  ipcMain.handle(IpcChannel.SettingsSpellcheckLanguages, (event): readonly string[] =>
    chromeWindowOf(event.sender) ? session.defaultSession.availableSpellCheckerLanguages : [],
  );
  ipcMain.handle(IpcChannel.SettingsPickFolder, async (event): Promise<string | null> => {
    const window = chromeWindowOf(event.sender);
    if (!window) {
      return null;
    }
    const result = await dialog.showOpenDialog(window, {
      title: 'Save downloads in',
      properties: ['openDirectory', 'createDirectory'],
    });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });
  ipcMain.on(IpcChannel.SettingsOpenLicences, (event) => {
    if (chromeWindowOf(event.sender)) {
      void shell.openPath(shippedFile('license/THIRD_PARTY_NOTICES.txt'));
    }
  });
  ipcMain.handle(IpcChannel.SettingsExport, async (event): Promise<IpcResult<string | null>> => {
    const window = chromeWindowOf(event.sender);
    if (!window) {
      return { ok: false, code: 'INVALID_REQUEST', message: 'The settings could not be exported' };
    }
    const result = await dialog.showSaveDialog(window, {
      title: 'Export settings',
      defaultPath: join(app.getPath('documents'), 'portalogia-settings.json'),
      filters: [{ name: 'Settings', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) {
      return { ok: true, data: null };
    }
    try {
      // Only settings.json's own values: the password and secrets live elsewhere and are never in it.
      writeFileSync(result.filePath, `${JSON.stringify(store.get(), null, 2)}\n`, 'utf-8');
      return { ok: true, data: result.filePath };
    } catch {
      return { ok: false, code: 'WRITE_FAILED', message: 'The file could not be written' };
    }
  });
  ipcMain.handle(IpcChannel.SettingsImport, async (event): Promise<IpcResult<string | null>> => {
    const window = chromeWindowOf(event.sender);
    if (!window) {
      return { ok: false, code: 'INVALID_REQUEST', message: 'The settings could not be imported' };
    }
    const result = await dialog.showOpenDialog(window, {
      title: 'Import settings',
      properties: ['openFile'],
      filters: [{ name: 'Settings', extensions: ['json'] }],
    });
    const file = result.canceled ? undefined : result.filePaths[0];
    if (!file) {
      return { ok: true, data: null };
    }
    try {
      const text = readFileSync(file, 'utf-8');
      if (text.length > MAX_IMPORT_BYTES) {
        return { ok: false, code: 'INVALID_SETTING', message: 'That file is too large to be a settings file' };
      }
      const error = store.importAll(JSON.parse(text));
      return error === null ? { ok: true, data: file } : { ok: false, code: 'INVALID_SETTING', message: error };
    } catch {
      return { ok: false, code: 'INVALID_SETTING', message: 'That file is not a Portalogia settings file' };
    }
  });
}
