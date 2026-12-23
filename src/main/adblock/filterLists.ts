// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

import { createHash } from 'node:crypto';
import { ElectronBlocker, fullLists } from '@ghostery/adblocker-electron';

/**
 * Where the ad blocker's engine comes from (SEC-012). The app ships an engine built from pinned, hash-checked lists
 * and script library (`scripts/update-adblock-lists.mjs`), and refreshes only the lists while it runs. The script
 * library, the one part that runs code in pages, is always the pinned one: never downloaded at run time, and put back
 * into any engine read from the refresh cache. A tampered list can then block or hide the wrong things, but can't add
 * a script.
 */

/** No list is anywhere near this; a bigger download is refused rather than read. */
export const MAX_LIST_BYTES = 20 * 1024 * 1024;

/** How long a list download may take. */
const LIST_TIMEOUT_MS = 60_000;

/** An engine with no scripts at all: what a refresh uses when the pinned library is missing. */
const NO_SCRIPTS = '{}';

/** The `fetch` the lists are downloaded with (the global one in the app; a stand-in in tests). */
export type ListFetch = (url: string, init: { readonly signal: AbortSignal }) => Promise<Response>;

/**
 * Downloads one filter list as text: `https:` only, within `MAX_LIST_BYTES`, and within a time limit.
 * @param fetchImpl How to fetch.
 * @param url The list's address.
 * @param maxBytes The most bytes taken.
 * @returns The list.
 * @throws If the address isn't `https:`, the reply isn't a success, or it's too big.
 */
export async function fetchListText(fetchImpl: ListFetch, url: string, maxBytes: number = MAX_LIST_BYTES): Promise<string> {
  if (!url.startsWith('https://')) {
    throw new Error(`Refusing a filter list not on https: ${url}`);
  }
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(LIST_TIMEOUT_MS) });
  if (!response.ok || !response.body) {
    throw new Error(`Filter list ${url} failed: HTTP ${response.status}`);
  }
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error(`Filter list ${url} is too big (${declared} bytes)`);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error(`Filter list ${url} is too big (over ${maxBytes} bytes)`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf-8');
}

/**
 * Puts the pinned script library into an engine, in place of whatever it had: a cached engine's could have been
 * changed on disk.
 * @param engine The engine.
 * @param pinnedResources The pinned library's text, or `null` when it's missing (then the engine gets no scripts).
 */
export function usePinnedResources(engine: ElectronBlocker, pinnedResources: string | null): void {
  const data = pinnedResources ?? NO_SCRIPTS;
  engine.updateResources(data, createHash('sha256').update(data).digest('hex'));
}

/**
 * Builds an engine from freshly downloaded lists (the package's full set, in its order, as the shipped engine was
 * built) and the pinned script library.
 * @param fetchImpl How to fetch.
 * @param pinnedResources The pinned library's text, or `null`.
 * @param lists The lists' addresses.
 * @returns The engine.
 */
export async function buildRefreshedEngine(
  fetchImpl: ListFetch,
  pinnedResources: string | null,
  lists: readonly string[] = fullLists,
): Promise<ElectronBlocker> {
  const texts = await Promise.all(lists.map((url) => fetchListText(fetchImpl, url)));
  const engine = ElectronBlocker.parse(texts.join('\n'));
  usePinnedResources(engine, pinnedResources);
  return engine;
}
