// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-09

import { z } from 'zod';
import {
  imageFormatOf,
  type ImageResult,
  type SearchCategory,
  type SearchErrorReason,
  type SearchResultByCategory,
  type SearchTime,
  type VideoResult,
  type WebResult,
} from '@shared/search';
import type { QuotaReading, SearchProvider, SearchRequest, SearchResponse } from './SearchProvider';

/** Brave Search API's base address. */
export const BRAVE_API_BASE = 'https://api.search.brave.com/res/v1';

/** Each category's endpoint under `BRAVE_API_BASE`. */
const ENDPOINTS: Readonly<Record<SearchCategory, string>> = {
  web: '/web/search',
  images: '/images/search',
  videos: '/videos/search',
};

/** Websites per request: Brave's most (its `count` allows 1–20). */
export const WEB_BATCH = 20;
/** Videos per request: a multiple of 3, so the 3-wide grid's rows come out full (Brave allows up to 50). */
export const VIDEO_BATCH = 24;
/** Images per Load more. Brave's image search has no `offset`: each Load more asks for this many more, from the start. */
export const IMAGE_BATCH = 60;
/** The most images Brave returns for one query (its image `count` allows up to 200). */
export const IMAGE_MAX = 200;
/** The highest page Brave serves for web and video results (`offset` 0–9). */
export const MAX_PAGE = 9;
/** How long one request may take. */
const REQUEST_TIMEOUT_MS = 10_000;
/** The wait before the one retry after Brave's per-second limit (its window is 1 s, and it sends no `Retry-After`). */
const RATE_RETRY_MS = 1_100;

/** Brave's `freshness` values for the time filter (no entry: any time). */
const FRESHNESS: Readonly<Partial<Record<SearchTime, string>>> = { day: 'pd', week: 'pw', month: 'pm', year: 'py' };

/** An `http:`/`https:` address, the only kind a result may carry (anything else is dropped, not shown). */
const webUrl = z
  .string()
  .max(4096)
  .refine((value) => /^https?:\/\//i.test(value) && URL.canParse(value));

const webResponseSchema = z.object({
  query: z.object({ more_results_available: z.boolean().optional() }).passthrough().optional(),
  web: z
    .object({ results: z.array(z.object({ title: z.string().optional(), url: z.unknown() }).passthrough()) })
    .passthrough()
    .optional(),
});

const imageResponseSchema = z.object({
  results: z.array(
    z
      .object({
        title: z.string().optional(),
        url: z.unknown(),
        thumbnail: z.object({ src: z.unknown() }).passthrough().optional(),
        properties: z
          .object({ url: z.unknown(), width: z.number().optional(), height: z.number().optional() })
          .passthrough()
          .optional(),
      })
      .passthrough(),
  ),
});

const videoResponseSchema = z.object({
  results: z.array(
    z
      .object({
        title: z.string().optional(),
        url: z.unknown(),
        thumbnail: z.object({ src: z.unknown() }).passthrough().optional(),
      })
      .passthrough(),
  ),
});

const errorBodySchema = z.object({ error: z.object({ code: z.string().optional() }).passthrough() }).passthrough();

/** A string that is an http(s) address, or `null`. */
function urlOrNull(value: unknown): string | null {
  const parsed = webUrl.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** A pixel size that's a positive whole number, or `null`. */
function sizeOrNull(value: number | undefined): number | null {
  return value !== undefined && Number.isFinite(value) && value > 0 ? Math.round(value) : null;
}

/** A result's title, or its address when it has none. */
function titleOf(title: string | undefined, fallback: string): string {
  const trimmed = (title ?? '').trim();
  return (trimmed || fallback).slice(0, 500);
}

/**
 * Reads the monthly window from Brave's rate-limit headers. Each holds comma-separated values, the per-second window
 * first and the monthly one second (`X-RateLimit-Limit: 50, 0`, `X-RateLimit-Reset: 1, 1419704`).
 * @param headers The response's headers.
 * @returns The month's figures, or `null` if the headers aren't there.
 */
export function readQuotaHeaders(headers: Headers): QuotaReading | null {
  const second = (name: string): number | null => {
    const parts = (headers.get(name) ?? '').split(',').map((part) => part.trim());
    if (parts.length < 2) {
      return null;
    }
    const value = Number(parts[1]);
    return Number.isFinite(value) && value >= 0 ? value : null;
  };
  const limit = second('x-ratelimit-limit');
  const remaining = second('x-ratelimit-remaining');
  const reset = second('x-ratelimit-reset');
  if (limit === null && remaining === null && reset === null) {
    return null;
  }
  // A monthly limit of 0 means the plan has no request cap (it's paid in credits): there's no count to show.
  const capped = limit !== null && limit > 0;
  return { limit: capped ? limit : null, remaining: capped ? remaining : null, resetSeconds: reset };
}

/**
 * The request's query string. Safe search is always `strict`: there is no way to ask for anything else.
 * @param request What to search for.
 */
export function buildBraveParams(request: SearchRequest): URLSearchParams {
  const params = new URLSearchParams({ q: request.query, safesearch: 'strict' });
  const freshness = FRESHNESS[request.time];
  if (request.category === 'web') {
    params.set('count', String(WEB_BATCH));
    params.set('offset', String(request.page));
    params.set('result_filter', 'web');
    params.set('text_decorations', 'false');
  } else if (request.category === 'videos') {
    params.set('count', String(VIDEO_BATCH));
    params.set('offset', String(request.page));
  } else {
    params.set('count', String(Math.min(IMAGE_MAX, IMAGE_BATCH * (request.page + 1))));
  }
  if (freshness && request.category !== 'images') {
    params.set('freshness', freshness);
  }
  return params;
}

/** Turns a web response into results, dropping any without an http(s) address. */
function mapWeb(body: unknown, page: number): { items: WebResult[]; hasMore: boolean } | null {
  const parsed = webResponseSchema.safeParse(body);
  if (!parsed.success) {
    return null;
  }
  const items: WebResult[] = [];
  for (const result of parsed.data.web?.results ?? []) {
    const url = urlOrNull(result.url);
    if (url) {
      items.push({ title: titleOf(result.title, url), url });
    }
  }
  return { items, hasMore: (parsed.data.query?.more_results_available ?? false) && page < MAX_PAGE };
}

/** Turns an image response into this Load more's new results (Brave returns them all from the start each time). */
function mapImages(body: unknown, page: number): { items: ImageResult[]; hasMore: boolean } | null {
  const parsed = imageResponseSchema.safeParse(body);
  if (!parsed.success) {
    return null;
  }
  const asked = Math.min(IMAGE_MAX, IMAGE_BATCH * (page + 1));
  const all: ImageResult[] = [];
  for (const result of parsed.data.results) {
    const pageUrl = urlOrNull(result.url);
    const imageUrl = urlOrNull(result.properties?.url);
    const thumbUrl = urlOrNull(result.thumbnail?.src) ?? imageUrl;
    if (!pageUrl || !imageUrl || !thumbUrl) {
      continue;
    }
    all.push({
      title: titleOf(result.title, pageUrl),
      thumbUrl,
      imageUrl,
      pageUrl,
      width: sizeOrNull(result.properties?.width),
      height: sizeOrNull(result.properties?.height),
      format: imageFormatOf(imageUrl),
    });
  }
  return {
    items: all.slice(IMAGE_BATCH * page),
    hasMore: parsed.data.results.length >= asked && asked < IMAGE_MAX,
  };
}

/** Turns a video response into results. */
function mapVideos(body: unknown, page: number): { items: VideoResult[]; hasMore: boolean } | null {
  const parsed = videoResponseSchema.safeParse(body);
  if (!parsed.success) {
    return null;
  }
  const items: VideoResult[] = [];
  for (const result of parsed.data.results) {
    const url = urlOrNull(result.url);
    if (url) {
      items.push({ title: titleOf(result.title, url), url, thumbUrl: urlOrNull(result.thumbnail?.src) });
    }
  }
  return { items, hasMore: parsed.data.results.length >= VIDEO_BATCH && page < MAX_PAGE };
}

/**
 * What a refused request means, from its status and Brave's error code.
 * @param status The HTTP status.
 * @param code Brave's `error.code`, when the body had one.
 */
export function reasonForStatus(status: number, code: string | undefined): SearchErrorReason | 'retry' {
  if (status === 429) {
    return code === 'RATE_LIMITED' ? 'retry' : 'quota';
  }
  if (status === 402) {
    return 'quota';
  }
  if (status === 401 || status === 403 || status === 404 || code === 'SUBSCRIPTION_TOKEN_INVALID') {
    return 'bad-key';
  }
  if (code === 'OPTION_NOT_IN_PLAN') {
    return 'not-in-plan';
  }
  return 'bad-response';
}

/** How the provider reaches the network; `fetch`-shaped so tests can stand in for it. */
export type FetchLike = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<Response>;

/**
 * Brave's Search API. Builds each request (always `safesearch=strict`), validates every response before using it,
 * and keeps only what the page shows: no descriptions, no extra fields. The key goes only in Brave's own header.
 */
export class BraveSearchProvider implements SearchProvider {
  /**
   * @param fetchImpl How to reach the network (Electron's `net.fetch` in the app).
   * @param sleep How to wait before the one retry (injectable so tests needn't).
   */
  public constructor(
    private readonly fetchImpl: FetchLike,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  ) {}

  public async search<C extends SearchCategory>(request: SearchRequest<C>, apiKey: string): Promise<SearchResponse<C>> {
    const url = `${BRAVE_API_BASE}${ENDPOINTS[request.category]}?${buildBraveParams(request).toString()}`;
    for (let attempt = 0; ; attempt += 1) {
      let response: Response;
      try {
        response = await this.fetchImpl(url, {
          headers: { Accept: 'application/json', 'Accept-Encoding': 'gzip', 'X-Subscription-Token': apiKey },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch {
        return { ok: false, reason: 'network', quota: null };
      }
      const quota = readQuotaHeaders(response.headers);
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        body = null;
      }
      if (!response.ok) {
        const parsedError = errorBodySchema.safeParse(body);
        const reason = reasonForStatus(response.status, parsedError.success ? parsedError.data.error.code : undefined);
        if (reason === 'retry' && attempt === 0) {
          await this.sleep(RATE_RETRY_MS);
          continue;
        }
        return { ok: false, reason: reason === 'retry' ? 'rate-limited' : reason, quota };
      }
      const mapped =
        request.category === 'web'
          ? mapWeb(body, request.page)
          : request.category === 'images'
            ? mapImages(body, request.page)
            : mapVideos(body, request.page);
      if (!mapped) {
        return { ok: false, reason: 'bad-response', quota };
      }
      return { ok: true, items: mapped.items as SearchResultByCategory[C][], hasMore: mapped.hasMore, quota };
    }
  }
}
