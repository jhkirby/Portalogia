// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-09

import { test, expect } from '@playwright/test';
import {
  BraveSearchProvider,
  buildBraveParams,
  readQuotaHeaders,
  reasonForStatus,
  type FetchLike,
} from '../../src/main/search/BraveSearchProvider';

// All data here is made up (example.com addresses): no real API response is stored in the repo.

/** A fake network: answers each request with the next queued response, recording what was asked. */
function fakeFetch(...responses: Response[]): { fetch: FetchLike; calls: { url: string; headers: Record<string, string> }[] } {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  return {
    calls,
    fetch: async (url, init) => {
      calls.push({ url, headers: init.headers });
      const next = responses.shift();
      if (!next) {
        throw new Error('no more responses');
      }
      return next;
    },
  };
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

const noSleep = async (): Promise<void> => {};

test.describe('request building', () => {
  test('always asks for strict safe search, in every category', () => {
    for (const category of ['web', 'images', 'videos'] as const) {
      expect(buildBraveParams({ category, query: 'q', page: 0, time: 'any' }).get('safesearch')).toBe('strict');
    }
  });

  test('web: 20 per page, page index as offset, time as freshness', () => {
    const params = buildBraveParams({ category: 'web', query: 'cats', page: 2, time: 'week' });
    expect(params.get('q')).toBe('cats');
    expect(params.get('count')).toBe('20');
    expect(params.get('offset')).toBe('2');
    expect(params.get('freshness')).toBe('pw');
  });

  test('videos: 24 per page (three-wide rows)', () => {
    const params = buildBraveParams({ category: 'videos', query: 'cats', page: 1, time: 'any' });
    expect(params.get('count')).toBe('24');
    expect(params.get('offset')).toBe('1');
    expect(params.get('freshness')).toBeNull();
  });

  test('images: no offset or freshness; each Load more asks for 60 more from the start, up to 200', () => {
    expect(buildBraveParams({ category: 'images', query: 'c', page: 0, time: 'day' }).get('count')).toBe('60');
    expect(buildBraveParams({ category: 'images', query: 'c', page: 1, time: 'day' }).get('count')).toBe('120');
    expect(buildBraveParams({ category: 'images', query: 'c', page: 5, time: 'day' }).get('count')).toBe('200');
    const params = buildBraveParams({ category: 'images', query: 'c', page: 0, time: 'day' });
    expect(params.get('offset')).toBeNull();
    expect(params.get('freshness')).toBeNull();
  });
});

test.describe('quota headers', () => {
  test('reads the monthly window (the second value)', () => {
    const reading = readQuotaHeaders(
      new Headers({ 'x-ratelimit-limit': '1, 2000', 'x-ratelimit-remaining': '0, 1500', 'x-ratelimit-reset': '1, 86400' }),
    );
    expect(reading).toEqual({ limit: 2000, remaining: 1500, resetSeconds: 86400 });
  });

  test('a monthly limit of 0 means no cap to count', () => {
    const reading = readQuotaHeaders(
      new Headers({ 'x-ratelimit-limit': '50, 0', 'x-ratelimit-remaining': '49, 0', 'x-ratelimit-reset': '1, 1419704' }),
    );
    expect(reading).toEqual({ limit: null, remaining: null, resetSeconds: 1419704 });
  });

  test('no headers, no reading', () => {
    expect(readQuotaHeaders(new Headers())).toBeNull();
  });
});

test.describe('responses', () => {
  test('web results keep only title and address, drop non-web addresses, and know when there is more', async () => {
    const { fetch, calls } = fakeFetch(
      json({
        query: { more_results_available: true },
        web: {
          results: [
            { title: 'One', url: 'https://one.example.com/a', description: 'dropped' },
            { title: 'Bad', url: 'javascript:alert(1)' },
            { url: 'https://two.example.com/' },
          ],
        },
      }),
    );
    const response = await new BraveSearchProvider(fetch, noSleep).search({ category: 'web', query: 'x', page: 0, time: 'any' }, 'KEY123456');
    expect(response).toMatchObject({
      ok: true,
      hasMore: true,
      items: [
        { title: 'One', url: 'https://one.example.com/a' },
        { title: 'https://two.example.com/', url: 'https://two.example.com/' },
      ],
    });
    expect((response as { items: unknown[] }).items[0]).toEqual({ title: 'One', url: 'https://one.example.com/a' });
    expect(calls[0]?.headers['X-Subscription-Token']).toBe('KEY123456');
    expect(calls[0]?.url.startsWith('https://api.search.brave.com/res/v1/web/search?')).toBe(true);
  });

  test('page 9 is the last web page, whatever Brave says', async () => {
    const { fetch } = fakeFetch(json({ query: { more_results_available: true }, web: { results: [] } }));
    const response = await new BraveSearchProvider(fetch, noSleep).search({ category: 'web', query: 'x', page: 9, time: 'any' }, 'KEY123456');
    expect(response).toMatchObject({ ok: true, hasMore: false });
  });

  test('images map to thumbnail, original, page, size and type; a Load more returns only the new ones', async () => {
    const image = (n: number) => ({
      title: `Image ${n}`,
      url: `https://page.example.com/${n}`,
      thumbnail: { src: `https://thumbs.example.com/${n}.jpg` },
      properties: { url: `https://img.example.com/${n}.png`, width: 1200, height: 800 },
    });
    const first = Array.from({ length: 60 }, (_, n) => image(n));
    const both = Array.from({ length: 120 }, (_, n) => image(n));
    const { fetch } = fakeFetch(json({ results: first }), json({ results: both }));
    const provider = new BraveSearchProvider(fetch, noSleep);
    const page0 = await provider.search({ category: 'images', query: 'x', page: 0, time: 'any' }, 'KEY123456');
    expect(page0).toMatchObject({ ok: true, hasMore: true });
    expect((page0 as { items: unknown[] }).items[0]).toEqual({
      title: 'Image 0',
      thumbUrl: 'https://thumbs.example.com/0.jpg',
      imageUrl: 'https://img.example.com/0.png',
      pageUrl: 'https://page.example.com/0',
      width: 1200,
      height: 800,
      format: 'png',
    });
    const page1 = await provider.search({ category: 'images', query: 'x', page: 1, time: 'any' }, 'KEY123456');
    expect((page1 as { items: { title: string }[] }).items.map((item) => item.title)[0]).toBe('Image 60');
    expect((page1 as { items: unknown[] }).items).toHaveLength(60);
  });

  test('fewer images than asked for means no more', async () => {
    const { fetch } = fakeFetch(json({ results: [] }));
    const response = await new BraveSearchProvider(fetch, noSleep).search({ category: 'images', query: 'x', page: 0, time: 'any' }, 'KEY123456');
    expect(response).toMatchObject({ ok: true, hasMore: false, items: [] });
  });

  test('videos keep title, page and thumbnail', async () => {
    const { fetch } = fakeFetch(
      json({ results: [{ title: 'A video', url: 'https://video.example.com/v', thumbnail: { src: 'https://thumbs.example.com/v.jpg' } }] }),
    );
    const response = await new BraveSearchProvider(fetch, noSleep).search({ category: 'videos', query: 'x', page: 0, time: 'any' }, 'KEY123456');
    expect(response).toMatchObject({
      ok: true,
      hasMore: false,
      items: [{ title: 'A video', url: 'https://video.example.com/v', thumbUrl: 'https://thumbs.example.com/v.jpg' }],
    });
  });

  test('a malformed body is a bad response, not a crash', async () => {
    const { fetch } = fakeFetch(json({ results: 'nope' }));
    const response = await new BraveSearchProvider(fetch, noSleep).search({ category: 'videos', query: 'x', page: 0, time: 'any' }, 'KEY123456');
    expect(response).toMatchObject({ ok: false, reason: 'bad-response' });
  });

  test('a network failure is reported as such', async () => {
    const response = await new BraveSearchProvider(async () => {
      throw new Error('offline');
    }, noSleep).search({ category: 'web', query: 'x', page: 0, time: 'any' }, 'KEY123456');
    expect(response).toMatchObject({ ok: false, reason: 'network' });
  });
});

test.describe('refusals', () => {
  test('a refused key', async () => {
    const { fetch } = fakeFetch(json({ error: { code: 'SUBSCRIPTION_TOKEN_INVALID' } }, 422));
    const response = await new BraveSearchProvider(fetch, noSleep).search({ category: 'web', query: 'x', page: 0, time: 'any' }, 'KEY123456');
    expect(response).toMatchObject({ ok: false, reason: 'bad-key' });
  });

  test('the per-second limit is retried once, then reported', async () => {
    const limited = (): Response => json({ error: { code: 'RATE_LIMITED' } }, 429);
    const once = fakeFetch(limited(), json({ web: { results: [] } }));
    expect(await new BraveSearchProvider(once.fetch, noSleep).search({ category: 'web', query: 'x', page: 0, time: 'any' }, 'KEY123456')).toMatchObject({
      ok: true,
    });
    expect(once.calls).toHaveLength(2);
    const twice = fakeFetch(limited(), limited());
    expect(await new BraveSearchProvider(twice.fetch, noSleep).search({ category: 'web', query: 'x', page: 0, time: 'any' }, 'KEY123456')).toMatchObject({
      ok: false,
      reason: 'rate-limited',
    });
  });

  test('the monthly quota and used-up credit are the quota, never retried', async () => {
    const quota = fakeFetch(json({ error: { code: 'QUOTA_LIMITED' } }, 429, { 'x-ratelimit-reset': '1, 3600' }));
    const response = await new BraveSearchProvider(quota.fetch, noSleep).search({ category: 'web', query: 'x', page: 0, time: 'any' }, 'KEY123456');
    expect(response).toMatchObject({ ok: false, reason: 'quota', quota: { resetSeconds: 3600 } });
    expect(quota.calls).toHaveLength(1);
    expect(reasonForStatus(402, 'CREDIT_EXHAUSTED')).toBe('quota');
    expect(reasonForStatus(402, 'USAGE_LIMIT_EXCEEDED')).toBe('quota');
  });

  test('a category not in the plan', () => {
    expect(reasonForStatus(400, 'OPTION_NOT_IN_PLAN')).toBe('not-in-plan');
  });
});
