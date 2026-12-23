// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { join } from 'node:path';
import { WebContentsView, type BrowserWindow } from 'electron';
import type { GateMode } from '@shared/ipc-contract';
import { loadAppPage } from '../protocol/appPages';
import { gateBackgroundColor, type GateService } from '../windows/GateWindow';

/**
 * Some tab view may be put back on the window while it's covered (a page finishing its load, a tab coming back): the
 * cover is raised above everything again this often, so nothing shows through it for longer.
 */
const RAISE_EVERY_MS = 400;

/**
 * The password screen laid over every window of a running app: when it's locked after being idle (app login), and
 * after Forgot password from a Secrets tab or Settings, which leaves no password until a new one is set. Each window
 * gets a view of the password screen (`setup.html`) over its whole content, above every tab; the tabs keep running
 * underneath but can't be seen, clicked or typed into, and the menu (every shortcut) is off until it's done.
 */
export class AppCovers {
  private readonly covers = new Map<BrowserWindow, { readonly view: WebContentsView; readonly fit: () => void }>();
  private raiseTimer: ReturnType<typeof setInterval> | null = null;

  /**
   * @param gates Where each cover's page is registered.
   * @param windows The app's windows now.
   * @param setMenuEnabled Takes the menu away while covered, and puts it back.
   */
  public constructor(
    private readonly gates: GateService,
    private readonly windows: () => readonly BrowserWindow[],
    private readonly setMenuEnabled: (enabled: boolean) => void,
  ) {}

  /** Whether the app is covered now. */
  public get covered(): boolean {
    return this.covers.size > 0;
  }

  /**
   * Covers every window. A second call while covered only changes what the covers ask for, when it's the setup.
   * @param mode `'lock'` to give the password, `'setup'` to set a new one.
   */
  public cover(mode: Extract<GateMode, 'lock' | 'setup'>): void {
    if (this.covered) {
      if (mode === 'setup') {
        // Already covered: a page reloaded asks main again which screen it is.
        for (const [window, { view }] of this.covers) {
          this.gates.register(view.webContents, 'setup', window, () => this.uncover());
          view.webContents.reload();
        }
      }
      return;
    }
    this.setMenuEnabled(false);
    for (const window of this.windows()) {
      if (window.isDestroyed()) {
        continue;
      }
      const view = new WebContentsView({
        webPreferences: {
          preload: join(__dirname, '../preload/gate.cjs'),
          contextIsolation: true,
          sandbox: true,
          nodeIntegration: false,
          webSecurity: true,
          spellcheck: false,
        },
      });
      // The screen's own colour until its page paints, not a view's default white: no flash as the app is covered.
      view.setBackgroundColor(gateBackgroundColor());
      view.webContents.on('will-navigate', (event) => event.preventDefault());
      view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      this.gates.register(view.webContents, mode, window, () => this.uncover());
      window.contentView.addChildView(view);
      const fit = (): void => {
        const [width = 0, height = 0] = window.getContentSize();
        view.setBounds({ x: 0, y: 0, width, height });
      };
      fit();
      window.on('resize', fit);
      window.once('closed', () => this.covers.delete(window));
      this.covers.set(window, { view, fit });
      void loadAppPage(view.webContents, 'setup.html').then(() => {
        if (!view.webContents.isDestroyed()) {
          view.webContents.focus();
        }
      });
    }
    this.raiseTimer = setInterval(() => this.raise(), RAISE_EVERY_MS);
  }

  /** Takes every cover off, and the menu comes back. Called once the password is given or set. */
  public uncover(): void {
    if (this.raiseTimer) {
      clearInterval(this.raiseTimer);
      this.raiseTimer = null;
    }
    for (const [window, { view, fit }] of this.covers) {
      if (!window.isDestroyed()) {
        window.removeListener('resize', fit);
        window.contentView.removeChildView(view);
      }
      view.webContents.close();
    }
    this.covers.clear();
    this.setMenuEnabled(true);
  }

  /** Puts each cover back on top of its window's views. */
  private raise(): void {
    for (const [window, { view }] of this.covers) {
      if (window.isDestroyed()) {
        continue;
      }
      const children = window.contentView.children;
      if (children[children.length - 1] !== view) {
        window.contentView.addChildView(view);
      }
    }
  }
}
