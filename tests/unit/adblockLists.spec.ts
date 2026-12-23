// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

import { test, expect } from '@playwright/test';
import { ElectronBlocker, Request } from '@ghostery/adblocker-electron';
import { buildRefreshedEngine, fetchListText, usePinnedResources, type ListFetch } from '../../src/main/adblock/filterLists';

// The ad blocker's scripts are always the pinned ones, and a list refresh is bounded (SEC-012).

/** A script library holding one script, named as given. */
function library(name: string): string {
  return JSON.stringify({
    scriptlets: [{ name, aliases: [], body: 'function x(){}', dependencies: [], executionWorld: 'MAIN', requiresTrust: false }],
    redirects: [],
  });
}

/** The names of the scripts an engine would run. */
function scriptNames(engine: ElectronBlocker): string[] {
  return (engine.resources as unknown as { scriptlets: { name: string }[] }).scriptlets.map((script) => script.name);
}

/** A `fetch` answering from a table, recording what it was asked for. */
function fakeFetch(replies: Record<string, string | { status: number }>, asked: string[] = []): ListFetch {
  return async (url) => {
    asked.push(url);
    const reply = replies[url];
    if (reply === undefined || typeof reply !== 'string') {
      return new Response('nope', { status: typeof reply === 'object' ? reply.status : 404 });
    }
    return new Response(reply, { status: 200 });
  };
}

test.describe('ad-block lists', () => {
  test('a list is fetched as text over https only, and an error reply is refused', async () => {
    const lists = fakeFetch({ 'https://lists.example/a.txt': '||ads.example^' });
    expect(await fetchListText(lists, 'https://lists.example/a.txt')).toBe('||ads.example^');
    await expect(fetchListText(lists, 'http://lists.example/a.txt')).rejects.toThrow('not on https');
    await expect(fetchListText(fakeFetch({ 'https://lists.example/b.txt': { status: 500 } }), 'https://lists.example/b.txt')).rejects.toThrow(
      'HTTP 500',
    );
  });

  test('a list over the limit is refused, whether or not it says how big it is', async () => {
    const big = 'x'.repeat(5_000);
    const declared: ListFetch = async () => new Response(big, { status: 200, headers: { 'content-length': String(big.length) } });
    await expect(fetchListText(declared, 'https://lists.example/big.txt', 1_000)).rejects.toThrow('too big');
    // No length given: counted as it arrives, and stopped once past the limit.
    const streamed: ListFetch = async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            for (let i = 0; i < 10; i++) {
              controller.enqueue(new TextEncoder().encode(big));
            }
            controller.close();
          },
        }),
        { status: 200 },
      );
    await expect(fetchListText(streamed, 'https://lists.example/big.txt', 20_000)).rejects.toThrow('too big');
  });

  test('a refreshed engine blocks by the downloaded lists but runs only the pinned scripts', async () => {
    const asked: string[] = [];
    const lists = fakeFetch(
      {
        'https://lists.example/one.txt': '||ads.example^',
        // A list naming a script the pinned library doesn't have can't bring one in.
        'https://lists.example/two.txt': 'example.com##+js(evil-script)',
      },
      asked,
    );
    const engine = await buildRefreshedEngine(lists, library('pinned-script'), [
      'https://lists.example/one.txt',
      'https://lists.example/two.txt',
    ]);
    expect(asked.sort()).toEqual(['https://lists.example/one.txt', 'https://lists.example/two.txt']);
    expect(engine.match(Request.fromRawDetails({ url: 'https://ads.example/x.js', sourceUrl: 'https://site.example/', type: 'script' })).match).toBe(
      true,
    );
    expect(scriptNames(engine)).toEqual(['pinned-script']);
  });

  test('an engine read back from the cache gets the pinned scripts in place of its own', () => {
    const tampered = ElectronBlocker.parse('||ads.example^');
    usePinnedResources(tampered, library('swapped-in-script'));
    const fromCache = ElectronBlocker.deserialize(tampered.serialize());
    expect(scriptNames(fromCache)).toEqual(['swapped-in-script']);

    usePinnedResources(fromCache, library('pinned-script'));
    expect(scriptNames(fromCache)).toEqual(['pinned-script']);
    // With no pinned library on hand, no scripts at all rather than the cache's.
    usePinnedResources(fromCache, null);
    expect(scriptNames(fromCache)).toEqual([]);
  });

  test('a refresh with any list failing builds nothing', async () => {
    const lists = fakeFetch({ 'https://lists.example/one.txt': '||ads.example^' });
    await expect(
      buildRefreshedEngine(lists, library('pinned-script'), ['https://lists.example/one.txt', 'https://lists.example/missing.txt']),
    ).rejects.toThrow('HTTP 404');
  });
});
