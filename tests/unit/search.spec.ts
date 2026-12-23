// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-23

import { test, expect } from '@playwright/test';
import {
  imageFormatOf,
  imageSizeOf,
  isSearchPageUrl,
  matchesResultFilter,
  parseSearchPageUrl,
  searchPageUrl,
} from '../../src/shared/search';
import { buildAppPageCsp, buildSearchPageCsp, buildTracePageCsp } from '../../src/shared/csp';
import { resolveAddressInput } from '../../src/shared/url';
import { searchPageSenderOf } from '../../src/main/ipc/searchSender';
import { serveSearchPage } from '../../src/main/protocol/searchPage';

test.describe('results page address', () => {
  test('round-trips a query and category', () => {
    const url = searchPageUrl('react docs & more', 'images');
    expect(url.startsWith('portalogia://search/?')).toBe(true);
    expect(parseSearchPageUrl(url)).toEqual({ query: 'react docs & more', category: 'images' });
  });

  test('refuses other pages, a missing or overlong query, and unknown types', () => {
    expect(parseSearchPageUrl('https://example.com/?q=x')).toBeNull();
    expect(parseSearchPageUrl('portalogia://home/?q=x')).toBeNull();
    expect(parseSearchPageUrl('portalogia://search/?type=web')).toBeNull();
    expect(parseSearchPageUrl('portalogia://search/?q=%20%20')).toBeNull();
    expect(parseSearchPageUrl(`portalogia://search/?q=${'a'.repeat(601)}`)).toBeNull();
    expect(parseSearchPageUrl('portalogia://search/?q=x&type=news')).toBeNull();
    expect(parseSearchPageUrl('portalogia://search/assets/x.js?q=x')).toBeNull();
    expect(parseSearchPageUrl('not a url')).toBeNull();
  });

  test('defaults to websites', () => {
    expect(parseSearchPageUrl('portalogia://search/?q=x')).toEqual({ query: 'x', category: 'web' });
  });

  test('isSearchPageUrl matches any results page and nothing else', () => {
    expect(isSearchPageUrl('portalogia://search/?q=x')).toBe(true);
    expect(isSearchPageUrl('PORTALOGIA://SEARCH/')).toBe(true);
    expect(isSearchPageUrl('portalogia://home/')).toBe(false);
    expect(isSearchPageUrl('https://search.example.com/')).toBe(false);
  });
});

test.describe('resolveAddressInput', () => {
  test('an address opens in either mode, with either engine', () => {
    for (const mode of ['url', 'search'] as const) {
      for (const engine of ['portalogia', 'google'] as const) {
        expect(resolveAddressInput('example.com', mode, engine)).toEqual({ kind: 'url', url: 'https://example.com/' });
      }
    }
  });

  test('URL mode refuses text that is not an address', () => {
    expect(resolveAddressInput('react docs', 'url', 'portalogia')).toEqual({ kind: 'reject' });
    expect(resolveAddressInput('react docs', 'url', 'google')).toEqual({ kind: 'reject' });
  });

  test('Search mode sends text to the results page, or Google', () => {
    expect(resolveAddressInput('react docs', 'search', 'portalogia')).toEqual({
      kind: 'search',
      url: 'portalogia://search/?q=react+docs&type=web',
    });
    expect(resolveAddressInput('react docs', 'search', 'google')).toEqual({
      kind: 'search',
      url: 'https://www.google.com/search?q=react%20docs',
    });
  });

  test('blank input goes nowhere, and portalogia addresses still open', () => {
    expect(resolveAddressInput('   ', 'search', 'portalogia')).toEqual({ kind: 'reject' });
    expect(resolveAddressInput('portalogia://home/', 'url', 'portalogia')).toEqual({ kind: 'url', url: 'portalogia://home/' });
  });

  test('an overlong search is cut to what Brave accepts', () => {
    const resolution = resolveAddressInput('word '.repeat(200), 'search', 'portalogia');
    expect(resolution.kind).toBe('search');
    expect(parseSearchPageUrl((resolution as { url: string }).url)?.query.length).toBeLessThanOrEqual(600);
  });
});

test.describe('image filters', () => {
  test('size buckets by the longest side', () => {
    expect(imageSizeOf(null, 100)).toBeNull();
    expect(imageSizeOf(256, 100)).toBe('icon');
    expect(imageSizeOf(257, 100)).toBe('medium');
    expect(imageSizeOf(800, 1023)).toBe('medium');
    expect(imageSizeOf(1024, 10)).toBe('large');
  });

  test('type from the extension', () => {
    expect(imageFormatOf('https://a.example/x.JPEG')).toBe('jpg');
    expect(imageFormatOf('https://a.example/x.jpg?w=2')).toBe('jpg');
    expect(imageFormatOf('https://a.example/x.png')).toBe('png');
    expect(imageFormatOf('https://a.example/x.svg')).toBe('svg');
    expect(imageFormatOf('https://a.example/image')).toBeNull();
    expect(imageFormatOf('https://a.example/x.tiff')).toBeNull();
    expect(imageFormatOf('nonsense')).toBeNull();
  });
});

test.describe('filter bar', () => {
  const result = { title: 'React Docs', url: 'https://react.dev/learn' };

  test('matches title or address, ignoring case', () => {
    expect(matchesResultFilter(result, 'docs')).toBe(true);
    expect(matchesResultFilter(result, 'REACT.DEV')).toBe(true);
    expect(matchesResultFilter(result, 'vue')).toBe(false);
  });

  test('blank matches everything', () => {
    expect(matchesResultFilter(result, '  ')).toBe(true);
  });
});

test.describe('results page policy', () => {
  test('built: connects nowhere, scripts only from itself, images from https, never framed', () => {
    const csp = buildSearchPageCsp(false);
    expect(csp).toContain("connect-src 'none'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain('unsafe-inline\'; script');
    expect(csp).toContain("img-src 'self' data: https:");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("form-action 'none'");
  });

  test('dev: only the dev server is reachable, for hot reload', () => {
    expect(buildSearchPageCsp(true)).toContain('connect-src ws://localhost:* http://localhost:*');
  });
});

test.describe('app and trace page policies (SEC-026)', () => {
  test('app pages show no web images', () => {
    for (const isDev of [false, true]) {
      const imgSrc = buildAppPageCsp(isDev).split('; ').find((directive) => directive.startsWith('img-src'));
      expect(imgSrc).toBe("img-src 'self' data: blob:");
    }
  });

  test('the trace view shows no blob: images either, and is otherwise the app-page policy', () => {
    for (const isDev of [false, true]) {
      const trace = buildTracePageCsp(isDev);
      expect(trace).toContain("img-src 'self' data:;");
      expect(trace).not.toMatch(/img-src[^;]*(blob:|https:)/);
      expect(trace).toBe(buildAppPageCsp(isDev).replace("img-src 'self' data: blob:", "img-src 'self' data:"));
    }
  });
});

test.describe('search channel sender check', () => {
  const mainFrame = { url: 'portalogia://search/?q=x' };
  const sender = { mainFrame };
  const resolve = (): string => 'tab-1';

  test('answers the top frame of a results page', () => {
    expect(searchPageSenderOf({ sender, senderFrame: mainFrame }, resolve)).toBe('tab-1');
  });

  test('refuses a website, a subframe, a missing frame, and an unknown tab', () => {
    const site = { url: 'https://evil.example/' };
    expect(searchPageSenderOf({ sender: { mainFrame: site }, senderFrame: site }, resolve)).toBeNull();
    const subframe = { url: 'portalogia://search/?q=x' };
    expect(searchPageSenderOf({ sender, senderFrame: subframe }, resolve)).toBeNull();
    expect(searchPageSenderOf({ sender, senderFrame: null }, resolve)).toBeNull();
    expect(searchPageSenderOf({ sender, senderFrame: mainFrame }, () => undefined)).toBeNull();
  });
});

test.describe('results page server, under the dev server', () => {
  test("passes on the page's Accept and Sec-Fetch-Dest, so a stylesheet comes back as CSS", async () => {
    const asked: Record<string, string>[] = [];
    const response = await serveSearchPage(
      new URL('portalogia://search/styles/tokens/colors.css'),
      {
        devServerUrl: 'http://localhost:5173',
        rendererDir: '',
        fetchDev: async (_url, headers) => {
          asked.push(headers);
          return new Response(':root{}', { headers: { 'content-type': 'text/css' } });
        },
      },
      new Headers({ accept: 'text/css,*/*;q=0.1', 'sec-fetch-dest': 'style', cookie: 'never-forwarded' }),
    );
    expect(asked).toEqual([{ accept: 'text/css,*/*;q=0.1', 'sec-fetch-dest': 'style' }]);
    expect(response.headers.get('content-type')).toBe('text/css');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });
});
