// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { join } from 'node:path';
import { app, BrowserWindow, ipcMain, nativeTheme, type Rectangle, type WebContents } from 'electron';
import { z } from 'zod';
import type { GateMode } from '@shared/ipc-contract';
import { MAX_PASSWORD_CHARS, type PasswordResult } from '@shared/passwordRules';
import type { AdBlocker } from '../adblock/AdBlocker';
import { markNotChrome } from '../ipc/senderGuards';
import { loadAppPage } from '../protocol/appPages';
import type { PasswordService } from '../security/PasswordService';
import { applyChromeContentSecurityPolicy } from './MainWindow';
import { watchTitlebarHover } from './titlebarHover';

/** Longer than any password can be, in UTF-16 units (30 characters, each up to two units): refused before scrypt. */
const passwordRequestSchema = z.object({ password: z.string().min(1).max(MAX_PASSWORD_CHARS * 2) });

/** How long the screen takes to fade once the password is set or given. Matches `.gate--done` in setup.css. */
const FADE_OUT_MS = 300;

/**
 * How far down the window the screen's title bar reaches, in CSS pixels: flush with the top, so just its height. Must match
 * `.gate__titlebar` in setup.css.
 */
const GATE_TITLEBAR_BOTTOM_PX = 40;

/**
 * The password screen's own background (`--color-chrome-bg` in colors.css), for the moment before its page paints: a
 * view's default is white, which flashes over a dark app.
 */
export function gateBackgroundColor(): string {
  return nativeTheme.shouldUseDarkColors ? '#202124' : '#f1f3f4';
}

/** A page showing the password screen, what it's for, the window it's in, and what to do once it's done. */
interface GatePage {
  mode: GateMode;
  readonly window: BrowserWindow;
  readonly onDone: () => void;
}

/**
 * The password screen (`setup.html`, `GateScreen`), in its own window or over an idle app (settings.md, "Password
 * setup screen", "App login"). Only a page registered here is answered on the `gate:` channels, and only for what
 * its mode allows: setting the first password on the setup screen, giving it on the login and lock screens. Main
 * checks every rule again (`PasswordService`), whatever the page did.
 */
export class GateService {
  private readonly pages = new Map<number, GatePage>();

  /** @param passwords The password and the secrets it seals. */
  public constructor(private readonly passwords: PasswordService) {
    ipcMain.handle('gate:mode', (event): GateMode | null => this.pages.get(event.sender.id)?.mode ?? null);
    ipcMain.handle('gate:set-password', async (event, raw: unknown): Promise<PasswordResult> => {
      const page = this.pages.get(event.sender.id);
      const parsed = passwordRequestSchema.safeParse(raw);
      if (!page || page.mode !== 'setup' || !parsed.success) {
        return { ok: false, message: 'The password could not be set' };
      }
      const result = await this.passwords.set(parsed.data.password);
      if (result.ok) {
        this.finish(event.sender);
      }
      return result;
    });
    ipcMain.handle('gate:unlock', async (event, raw: unknown): Promise<PasswordResult> => {
      const page = this.pages.get(event.sender.id);
      const parsed = passwordRequestSchema.safeParse(raw);
      if (!page || page.mode === 'setup' || !parsed.success) {
        return { ok: false, message: 'That password is not right' };
      }
      const result = await this.passwords.unlock(parsed.data.password);
      if (result.ok) {
        this.finish(event.sender);
      }
      return result;
    });
    // By the window it was registered with: a cover is a view in the app's window, which `fromWebContents` can't find.
    ipcMain.on('gate:minimize', (event) => {
      const page = this.pages.get(event.sender.id);
      if (page && !page.window.isDestroyed()) {
        page.window.minimize();
      }
    });
    ipcMain.on('gate:close', (event) => {
      const page = this.pages.get(event.sender.id);
      if (page && !page.window.isDestroyed()) {
        page.window.close();
      }
    });
  }

  /**
   * Answers a page on the `gate:` channels from now on.
   * @param contents The page.
   * @param mode What it's for.
   * @param window The window it's shown in: the one its − and × act on, and whose title bar it glows along.
   * @param onDone Called once, when the password is set or given.
   */
  public register(contents: WebContents, mode: GateMode, window: BrowserWindow, onDone: () => void): void {
    const known = this.pages.has(contents.id);
    this.pages.set(contents.id, { mode, window, onDone });
    if (!known) {
      contents.once('destroyed', () => this.pages.delete(contents.id));
      // The title bar is the window's drag region, which gets no pointer events: main says where the pointer is.
      watchTitlebarHover(window, { contents, height: GATE_TITLEBAR_BOTTOM_PX });
    }
  }

  private finish(contents: WebContents): void {
    const page = this.pages.get(contents.id);
    if (page) {
      this.pages.delete(contents.id);
      page.onDone();
    }
  }
}

/**
 * Opens the password screen in a window of its own, before anything else of the app exists: no tabs, no menu, no
 * session restored, so no site is contacted until the password is set or given. Closing it before then quits.
 * @param gates Where its page is registered.
 * @param mode The setup or the login screen.
 * @param adBlocker Where its page's content security policy is registered (as the chrome's is).
 * @returns Once the password is set or given: the window's place, for the app's window to open in, and a function
 *   that fades the screen out and closes it (call it once the app's window is ready).
 */
export function openGateWindow(
  gates: GateService,
  mode: Exclude<GateMode, 'lock'>,
  adBlocker: AdBlocker,
): Promise<{ bounds: Rectangle; maximized: boolean; close: () => void }> {
  const offscreen = !app.isPackaged && process.env['PORTALOGIA_TEST_OFFSCREEN'] === '1';
  const window = new BrowserWindow({
    ...(offscreen ? { x: -20000, y: -20000, skipTaskbar: true } : {}),
    width: 1280,
    height: 800,
    minWidth: 1280,
    minHeight: 800,
    show: false,
    frame: false,
    backgroundColor: gateBackgroundColor(),
    icon: join(__dirname, '../../resources/icon.ico'),
    webPreferences: {
      preload: join(__dirname, '../preload/gate.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      experimentalFeatures: false,
      spellcheck: false,
    },
  });
  // No menu: none of the app's shortcuts reach this window.
  window.setMenu(null);
  markNotChrome(window.webContents);
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  applyChromeContentSecurityPolicy(window, adBlocker);
  window.once('ready-to-show', () => (offscreen ? window.showInactive() : window.show()));

  return new Promise((resolve) => {
    let done = false;
    window.on('closed', () => {
      if (!done) {
        app.quit();
      }
    });
    gates.register(window.webContents, mode, window, () => {
      done = true;
      resolve({
        bounds: window.getBounds(),
        maximized: window.isMaximized(),
        close: () => {
          if (window.isDestroyed()) {
            return;
          }
          // The page fades itself (`.gate--done`); the window goes once it has.
          setTimeout(() => {
            if (!window.isDestroyed()) {
              window.destroy();
            }
          }, FADE_OUT_MS);
        },
      });
    });
    void loadAppPage(window.webContents, 'setup.html');
  });
}
