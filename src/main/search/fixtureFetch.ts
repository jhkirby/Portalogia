// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-09

import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FetchLike } from './BraveSearchProvider';

/**
 * A stand-in for the network, for end-to-end tests only (`PORTALOGIA_TEST_SEARCH_FIXTURE`, ignored by a packaged
 * build): answers each Brave request from a folder of **hand-written** responses instead, so tests never call the
 * real API and no real results are ever stored. In the folder:
 * - `<category>-p<page>.json` (`web-p0.json`, `images-p0.json`, …): the body for that category's page; a missing one
 *   answers with no results.
 * - `headers.json`, optional: rate-limit headers to send with every answer, to script the quota.
 * - `refuse.json`, optional: `{ "status": 429, "code": "QUOTA_LIMITED" }` makes every request refused that way.
 * - `requests.log` is appended with one line per request, so a test can count them.
 * @param folder The fixture folder.
 */
export function fixtureFetch(folder: string): FetchLike {
  const readJson = (name: string): unknown => {
    const path = join(folder, name);
    return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as unknown) : null;
  };
  return (url) => {
    const parsed = new URL(url);
    const category = parsed.pathname.includes('/images/') ? 'images' : parsed.pathname.includes('/videos/') ? 'videos' : 'web';
    const count = Number(parsed.searchParams.get('count') ?? '0');
    // Images have no offset: their page is how many batches of 60 were asked for.
    const page = category === 'images' ? Math.max(0, Math.ceil(count / 60) - 1) : Number(parsed.searchParams.get('offset') ?? '0');
    appendFileSync(join(folder, 'requests.log'), `${category} ${page} ${parsed.searchParams.toString()}\n`);

    const headers = new Headers({ 'content-type': 'application/json' });
    const scripted = readJson('headers.json');
    if (scripted && typeof scripted === 'object') {
      for (const [name, value] of Object.entries(scripted as Record<string, unknown>)) {
        headers.set(name, String(value));
      }
    }
    const refuse = readJson('refuse.json') as { status?: number; code?: string } | null;
    if (refuse?.status) {
      return Promise.resolve(
        new Response(JSON.stringify({ type: 'ErrorResponse', error: { code: refuse.code, status: refuse.status } }), {
          status: refuse.status,
          headers,
        }),
      );
    }
    const body = readJson(`${category}-p${page}.json`) ?? (category === 'web' ? { web: { results: [] } } : { results: [] });
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers }));
  };
}
