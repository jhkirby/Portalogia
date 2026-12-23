// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { BrowserWindow, type WebContents } from 'electron';

/**
 * The window whose own chrome page (tab bar, toolbar, sidebar) sent an IPC
 * message, or `null` if anything else sent it.
 *
 * `BrowserWindow.fromWebContents` alone is not enough to tell: it also
 * returns the window for a tab's `WebContentsView` mounted in it, so a tab's
 * page — an arbitrary website, if its renderer is compromised — would pass
 * as the chrome. Requiring the sender to be the window's *own* webContents
 * is what keeps the chrome-only channels chrome-only.
 * @param sender The `event.sender` of an IPC message.
 */
export function chromeWindowOf(sender: WebContents): BrowserWindow | null {
  if (notChrome.has(sender)) {
    return null;
  }
  const window = BrowserWindow.fromWebContents(sender);
  return window && !window.isDestroyed() && window.webContents === sender ? window : null;
}

/** A window's own pages that aren't the chrome: the password screen's window (`GateWindow`). */
const notChrome = new WeakSet<WebContents>();

/**
 * Marks a window's own page as not the chrome, so none of the chrome's channels answer it: the password screen is a
 * window's own page too, but must reach nothing until the password is given.
 * @param contents The window's `webContents`.
 */
export function markNotChrome(contents: WebContents): void {
  notChrome.add(contents);
}

/**
 * Whether an IPC message came from a chrome page rather than a tab's page.
 * @param event Any IPC event.
 */
export function isChromeSender(event: { sender: WebContents }): boolean {
  return chromeWindowOf(event.sender) !== null;
}
