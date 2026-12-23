// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

import { readFile } from 'node:fs/promises';
import { extname, isAbsolute, join, relative } from 'node:path';
import { APP_PAGE_HOST, APP_PAGE_SCHEME } from '@shared/constants';

/**
 * Serving the app's own pages (`portalogia-app://app/<page>`, see `appPages.ts`) from the built pages' folder. Apart
 * from the loader so it can be tested without Electron.
 */

/** Each served file's type, by extension: what the built pages are made of. */
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
};

/**
 * Where the built pages are.
 * @returns `out/renderer`, next to this bundle's `out/main` (inside `app.asar` when packaged).
 */
function builtPagesDir(): string {
  return join(__dirname, '../renderer');
}

/**
 * Whether an address or origin is one of the app's own pages (`portalogia-app://app`), for granting them what a page
 * of the app needs. The dev server's pages aren't: they are `http:` already.
 * @param url An address, or an origin as a permission check gives it.
 * @returns Whether it is.
 */
export function isAppPageAddress(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === `${APP_PAGE_SCHEME}:` && parsed.hostname === APP_PAGE_HOST;
  } catch {
    return false;
  }
}

/**
 * The built file an app-page address names.
 * @param url The address asked for.
 * @param rendererDir The built pages' folder.
 * @returns The file's path, or `null` for another scheme or host, a path that leads out of the folder, or a part that
 *   carries a separator, a drive or a NUL of its own.
 */
export function resolveAppPageFile(url: string, rendererDir: string = builtPagesDir()): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== `${APP_PAGE_SCHEME}:` || parsed.hostname !== APP_PAGE_HOST) {
    return null;
  }
  let parts: string[];
  try {
    parts = parsed.pathname.split('/').filter((part) => part !== '').map((part) => decodeURIComponent(part));
  } catch {
    return null;
  }
  if (
    parts.length === 0 ||
    parts.some((part) => part === '..' || part.includes('/') || part.includes('\\') || part.includes(':') || part.includes('\0'))
  ) {
    return null;
  }
  const file = join(rendererDir, ...parts);
  const inside = relative(rendererDir, file);
  return inside !== '' && !inside.startsWith('..') && !isAbsolute(inside) ? file : null;
}

/**
 * Answers a request for an app page or one of its files (`protocol.handle`). Read with `fs`, which reads inside
 * `app.asar`, and typed by extension.
 * @param request The request.
 * @param rendererDir The built pages' folder.
 * @returns The file, or a 404.
 */
export async function serveAppPage(request: Request, rendererDir: string = builtPagesDir()): Promise<Response> {
  const file = resolveAppPageFile(request.url, rendererDir);
  const type = file ? CONTENT_TYPES[extname(file).toLowerCase()] : undefined;
  if (!file || !type) {
    return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
  try {
    const body = await readFile(file);
    return new Response(new Uint8Array(body), {
      headers: { 'content-type': type, 'x-content-type-options': 'nosniff', 'cache-control': 'no-cache' },
    });
  } catch {
    return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
}
