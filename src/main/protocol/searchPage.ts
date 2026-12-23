// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-09

import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { buildSearchPageCsp } from '@shared/csp';

/** Content types for the files a built page is made of. */
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.json': 'application/json',
};

/** How the handler reaches its files: the dev server's address, or the built renderer folder. */
export interface SearchPageSource {
  /** The Vite dev server (`ELECTRON_RENDERER_URL`), when running under it. */
  readonly devServerUrl: string | null;
  /** The built renderer folder (`out/renderer`), used when there's no dev server. */
  readonly rendererDir: string;
  /** How to reach the dev server (Electron's `net.fetch`), with the headers to send. */
  readonly fetchDev: (url: string, headers: Record<string, string>) => Promise<Response>;
}

/** A plain 404. */
function notFound(): Response {
  return new Response('Not found', { status: 404 });
}

/**
 * The request headers passed on to the dev server. Vite answers a `.css` path with its JavaScript module (for an
 * `import`) unless the request says it wants a stylesheet: without these, every `<link rel="stylesheet">` came back
 * as `text/javascript`, which `nosniff` makes Chromium drop, and the page rendered unstyled.
 */
const FORWARDED_DEV_HEADERS = ['accept', 'sec-fetch-dest'] as const;

/**
 * Answers a `portalogia://search/…` request with the results page or one of its own files.
 *
 * Built: `/` is `search.html` and `/assets/…` its bundled scripts and styles, read from the renderer folder; any
 * other path, and anything that would step outside `assets` (`..`, an absolute path), is a 404. Under the dev server,
 * every path is passed through to it (`/` as `/search.html`), since Vite serves modules from many paths. Every
 * response carries the page's CSP, which also stops any other page from framing it.
 * @param url The request's address.
 * @param source Where the files come from.
 * @param requestHeaders The page's request headers; under the dev server, the ones Vite needs are passed on.
 */
export async function serveSearchPage(
  url: URL,
  source: SearchPageSource,
  requestHeaders: Headers = new Headers(),
): Promise<Response> {
  const isDev = source.devServerUrl !== null;
  const headers = (type: string): Record<string, string> => ({
    'content-type': type,
    'content-security-policy': buildSearchPageCsp(isDev),
    'x-content-type-options': 'nosniff',
    'cache-control': 'no-store',
  });

  if (source.devServerUrl !== null) {
    const path = url.pathname === '/' || url.pathname === '' ? '/search.html' : url.pathname;
    try {
      const forwarded: Record<string, string> = {};
      for (const name of FORWARDED_DEV_HEADERS) {
        const value = requestHeaders.get(name);
        if (value) {
          forwarded[name] = value;
        }
      }
      const upstream = await source.fetchDev(
        `${source.devServerUrl.replace(/\/$/, '')}${path}${path === '/search.html' ? '' : url.search}`,
        forwarded,
      );
      if (!upstream.ok) {
        return notFound();
      }
      const type = upstream.headers.get('content-type') ?? CONTENT_TYPES[extname(path)] ?? 'application/octet-stream';
      return new Response(await upstream.arrayBuffer(), { status: 200, headers: headers(type) });
    } catch {
      return notFound();
    }
  }

  let relative: string;
  if (url.pathname === '/' || url.pathname === '') {
    relative = 'search.html';
  } else if (url.pathname.startsWith('/assets/')) {
    relative = normalize(decodeURIComponent(url.pathname.slice(1)));
    if (!relative.startsWith(`assets${sep}`) || relative.includes('..')) {
      return notFound();
    }
  } else {
    return notFound();
  }
  const type = CONTENT_TYPES[extname(relative)];
  if (!type) {
    return notFound();
  }
  try {
    const body = await readFile(join(source.rendererDir, relative));
    return new Response(body, { status: 200, headers: headers(type) });
  } catch {
    return notFound();
  }
}
