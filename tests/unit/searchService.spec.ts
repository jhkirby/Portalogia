// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-09

import { test, expect } from '@playwright/test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SearchCategory, WebResult } from '../../src/shared/search';
import type { SecretCipher } from '../../src/main/browser/SecretStore';
import type { SearchProvider, SearchRequest, SearchResponse } from '../../src/main/search/SearchProvider';
import { normalizeApiKey, SearchKeyStore } from '../../src/main/search/SearchKeyStore';
import { SearchQuotaStore, startOfNextUtcMonth } from '../../src/main/search/SearchQuotaStore';
import { SearchService } from '../../src/main/search/SearchService';
import { SearchSettingsStore } from '../../src/main/search/SearchSettingsStore';
import { downloadImage, MAX_IMAGE_BYTES, suggestedImageName } from '../../src/main/search/imageDownload';

/** A reversible stand-in for `safeStorage`. */
const cipher = (available = true): SecretCipher => ({
  isAvailable: () => available,
  encrypt: (text) => Buffer.from(text.split('').reverse().join(''), 'utf8'),
  decrypt: (data) => data.toString('utf8').split('').reverse().join(''),
});

/** A provider that answers with made-up results and counts its requests. */
class FakeProvider implements SearchProvider {
  public readonly requests: SearchRequest[] = [];
  public next: SearchResponse | null = null;

  public async search<C extends SearchCategory>(request: SearchRequest<C>): Promise<SearchResponse<C>> {
    this.requests.push(request);
    if (this.next) {
      const answer = this.next;
      this.next = null;
      return answer as SearchResponse<C>;
    }
    const items: WebResult[] = Array.from({ length: 2 }, (_, n) => ({
      title: `${request.query} ${request.page}-${n}`,
      url: `https://example.com/${request.query}/${request.page}/${n}`,
    }));
    return { ok: true, items: items as never, hasMore: request.page < 2, quota: { limit: 100, remaining: 50, resetSeconds: 3600 } };
  }
}

function makeService(options: { envKey?: string | null; savedKey?: string } = {}) {
  const provider = new FakeProvider();
  const quota = new SearchQuotaStore(null);
  const keys = new SearchKeyStore(null, cipher(), options.envKey === undefined ? 'ENVKEY1234' : options.envKey);
  if (options.savedKey) {
    keys.set(options.savedKey);
  }
  const service = new SearchService(provider, quota, keys, new SearchSettingsStore(null));
  return { provider, quota, keys, service };
}

test.describe('SearchService: results held in RAM per tab', () => {
  test('asking again for the same page (Back, Reload) makes no request', async () => {
    const { provider, service } = makeService();
    const first = await service.fetch('tab', 'web', 'cats', 'any', false);
    const again = await service.fetch('tab', 'web', 'cats', 'any', false);
    expect(provider.requests).toHaveLength(1);
    expect(again).toEqual(first);
  });

  test('Load more is one request, appended', async () => {
    const { provider, service } = makeService();
    await service.fetch('tab', 'web', 'cats', 'any', false);
    const more = await service.fetch('tab', 'web', 'cats', 'any', true);
    expect(provider.requests.map((request) => request.page)).toEqual([0, 1]);
    expect(more).toMatchObject({ ok: true, loaded: { pages: 2, hasMore: true } });
    expect((more as { loaded: { items: unknown[] } }).loaded.items).toHaveLength(4);
    // Coming back later shows both batches, still with no request.
    await service.fetch('tab', 'web', 'cats', 'any', false);
    expect(provider.requests).toHaveLength(2);
  });

  test('a different query replaces what the tab held', async () => {
    const { provider, service } = makeService();
    await service.fetch('tab', 'web', 'cats', 'any', false);
    await service.fetch('tab', 'web', 'dogs', 'any', false);
    await service.fetch('tab', 'web', 'cats', 'any', false);
    expect(provider.requests).toHaveLength(3);
  });

  test('a changed time filter is a new request', async () => {
    const { provider, service } = makeService();
    await service.fetch('tab', 'web', 'cats', 'any', false);
    await service.fetch('tab', 'web', 'cats', 'week', false);
    expect(provider.requests.map((request) => request.time)).toEqual(['any', 'week']);
  });

  test("one tab's results are never served to another", async () => {
    const { provider, service } = makeService();
    await service.fetch('a', 'web', 'cats', 'any', false);
    await service.fetch('b', 'web', 'cats', 'any', false);
    expect(provider.requests).toHaveLength(2);
  });

  test('dropped once the results page leaves the tab history, and when the tab closes', async () => {
    const { service } = makeService();
    await service.fetch('a', 'web', 'cats', 'any', false);
    await service.fetch('b', 'web', 'cats', 'any', false);
    service.keepOnly('a', (query) => query === 'cats');
    expect(service.heldTabCount()).toBe(2);
    service.keepOnly('a', () => false);
    expect(service.heldTabCount()).toBe(1);
    service.forgetTab('b');
    expect(service.heldTabCount()).toBe(0);
  });

  test('no key: nothing is asked', async () => {
    const { provider, service } = makeService({ envKey: null });
    expect(await service.fetch('tab', 'web', 'cats', 'any', false)).toEqual({ ok: false, reason: 'no-key' });
    expect(provider.requests).toHaveLength(0);
  });

  test('the quota used up: nothing is asked', async () => {
    const { provider, quota, service } = makeService();
    quota.record(null, true);
    expect(await service.fetch('tab', 'web', 'cats', 'any', false)).toEqual({ ok: false, reason: 'quota' });
    expect(provider.requests).toHaveLength(0);
  });

  test('a quota refusal marks the quota used up', async () => {
    const { provider, service } = makeService();
    provider.next = { ok: false, reason: 'quota', quota: null };
    await service.fetch('tab', 'web', 'cats', 'any', false);
    expect(service.getQuota().exhausted).toBe(true);
  });
});

test.describe('SearchQuotaStore', () => {
  test('keeps the count, runs out at zero, and starts over at the reset time', () => {
    let now = Date.UTC(2026, 11, 9);
    const store = new SearchQuotaStore(null, () => now);
    store.record({ limit: 100, remaining: 5, resetSeconds: 60 }, false);
    expect(store.get()).toMatchObject({ limit: 100, remaining: 5, exhausted: false });
    store.record({ limit: 100, remaining: 0, resetSeconds: 60 }, false);
    expect(store.get()).toMatchObject({ exhausted: true, resetsAt: now + 60_000 });
    now += 61_000;
    expect(store.get().exhausted).toBe(false);
    store.dispose();
  });

  test('a refusal with no reset time waits for the next UTC month', () => {
    const now = Date.UTC(2026, 11, 9, 12);
    const store = new SearchQuotaStore(null, () => now);
    store.record(null, true);
    expect(store.get()).toMatchObject({ exhausted: true, resetsAt: Date.UTC(2027, 0, 1) });
    expect(startOfNextUtcMonth(now)).toBe(Date.UTC(2027, 0, 1));
    store.dispose();
  });

  test('saves only numbers, and ignores a damaged file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'portalogia-quota-'));
    try {
      const file = join(dir, 'search-quota.json');
      const store = new SearchQuotaStore(file);
      store.record({ limit: 100, remaining: 7, resetSeconds: 10 }, false);
      expect(Object.keys(JSON.parse(readFileSync(file, 'utf8')) as object).sort()).toEqual(['exhausted', 'limit', 'remaining', 'resetsAt']);
      store.dispose();
      writeFileSync(file, '{"limit":"lots"}');
      expect(new SearchQuotaStore(file).get()).toEqual({ limit: null, remaining: null, resetsAt: null, exhausted: false });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

test.describe('SearchKeyStore', () => {
  test('a saved key wins over .env, and is stored encrypted', () => {
    const dir = mkdtempSync(join(tmpdir(), 'portalogia-key-'));
    try {
      const file = join(dir, 'search-key.json');
      const store = new SearchKeyStore(file, cipher(), 'ENVKEY1234');
      expect(store.get()).toBe('ENVKEY1234');
      expect(store.set('  SAVEDKEY99  ')).toBe(true);
      expect(store.get()).toBe('SAVEDKEY99');
      expect(readFileSync(file, 'utf8')).not.toContain('SAVEDKEY99');
      expect(new SearchKeyStore(file, cipher(), null).get()).toBe('SAVEDKEY99');
      store.clear();
      expect(store.get()).toBe('ENVKEY1234');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('refuses to save without encryption, and anything that cannot be a key', () => {
    expect(new SearchKeyStore(null, cipher(false)).set('GOODKEY123')).toBe(false);
    expect(normalizeApiKey('short')).toBeNull();
    expect(normalizeApiKey('has space inside')).toBeNull();
    expect(normalizeApiKey('line\nbreak12345')).toBeNull();
    expect(normalizeApiKey(42)).toBeNull();
    expect(normalizeApiKey('BSA_abc-123.xyz')).toBe('BSA_abc-123.xyz');
  });
});

test.describe('image download', () => {
  const deps = (response: Response, chosen: string | null = 'C:/pics/cat') => {
    const written: { path: string; size: number }[] = [];
    return {
      written,
      deps: {
        defaultFolder: 'C:/pics',
        chooseSavePath: async () => chosen,
        fetchImage: async () => response,
        writeFile: async (path: string, data: Uint8Array) => {
          written.push({ path, size: data.byteLength });
        },
      },
    };
  };

  test('saves an image, adding its extension when the name has none', async () => {
    const { deps: d, written } = deps(new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } }));
    expect(await downloadImage('https://img.example.com/cat.png', 'Cat', d)).toEqual({ ok: true, path: 'C:/pics/cat.png' });
    expect(written).toEqual([{ path: 'C:/pics/cat.png', size: 3 }]);
  });

  test('a cancelled dialog fetches and writes nothing', async () => {
    let fetched = false;
    const result = await downloadImage('https://img.example.com/cat.png', 'Cat', {
      defaultFolder: 'C:/pics',
      chooseSavePath: async () => null,
      fetchImage: async () => {
        fetched = true;
        return new Response('');
      },
    });
    expect(result).toEqual({ ok: false, reason: 'cancelled' });
    expect(fetched).toBe(false);
  });

  test('refuses what is not an image, and what is too large', async () => {
    const html = deps(new Response('<html>', { headers: { 'content-type': 'text/html' } }));
    expect(await downloadImage('https://img.example.com/cat.png', 'Cat', html.deps)).toEqual({ ok: false, reason: 'not-image' });
    expect(html.written).toHaveLength(0);
    const big = deps(new Response('x', { headers: { 'content-type': 'image/jpeg', 'content-length': String(MAX_IMAGE_BYTES + 1) } }));
    expect(await downloadImage('https://img.example.com/cat.jpg', 'Cat', big.deps)).toEqual({ ok: false, reason: 'too-large' });
    expect(await downloadImage('file:///C:/secret.png', 'x', big.deps)).toEqual({ ok: false, reason: 'not-image' });
  });

  test('suggests a safe file name', () => {
    expect(suggestedImageName('https://img.example.com/a/cat.jpg', 'Cat')).toBe('cat.jpg');
    expect(suggestedImageName('https://img.example.com/image?id=1', 'A <bad>: name?')).toBe('A bad name');
  });
});
