// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

import type { WebContents } from 'electron';
import { APP_PAGE_HOST, APP_PAGE_SCHEME } from '@shared/constants';
import { rendererDevServerUrl } from '../platform/devServer';

/**
 * The app's own pages (the window, the tab pages, the overlays), served as `portalogia-app://app/<page>` rather than
 * as `file:` addresses. The packaged build turns off the extra rights Electron gives `file:` pages (SEC-006), which
 * leaves a `file:` page unable to load its own scripts; a scheme of the app's own gives every page one fixed origin
 * that reaches the built pages and nothing else on the computer. Under `npm run dev` they come from the dev server.
 */

/**
 * The start every address of an app page has, for telling the app's pages from anything else a view loads.
 * @returns The dev server's address with a trailing slash, or `portalogia-app://app/`.
 */
export function appPagePrefix(): string {
  const devServerUrl = rendererDevServerUrl();
  return devServerUrl ? `${devServerUrl}/` : `${APP_PAGE_SCHEME}://${APP_PAGE_HOST}/`;
}

/**
 * The address of one of the app's pages.
 * @param page The page's file, such as `terminal.html`.
 * @param query What to put in its query string, such as the tab's id.
 * @returns The address to load.
 */
export function appPageUrl(page: string, query: Readonly<Record<string, string>> = {}): string {
  const search = new URLSearchParams(query).toString();
  return `${appPagePrefix()}${page}${search ? `?${search}` : ''}`;
}

/**
 * Loads one of the app's pages into a view or window.
 * @param contents What to load it into.
 * @param page The page's file, such as `terminal.html`.
 * @param query What to put in its query string.
 * @returns The load, which a caller may wait for or leave.
 */
export function loadAppPage(contents: WebContents, page: string, query: Readonly<Record<string, string>> = {}): Promise<void> {
  return contents.loadURL(appPageUrl(page, query));
}
