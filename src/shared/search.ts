// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-09

/**
 * The search results page's shared vocabulary: what main fetches, what the page
 * (`portalogia://search`) shows, and the page's own address. Pure, so main, the
 * preload and the page share one copy and it can be unit-tested without Electron.
 */

/** The results page's own origin, served by main's `portalogia://` protocol handler. */
export const SEARCH_PAGE_ORIGIN = 'portalogia://search';

/** The page's address with no query: what a frame's URL must start with to use the page's channels. */
export const SEARCH_PAGE_PREFIX = `${SEARCH_PAGE_ORIGIN}/`;

/** The three result categories, in the order the page's tabs show them. */
export const SEARCH_CATEGORIES = ['web', 'images', 'videos'] as const;
export type SearchCategory = (typeof SEARCH_CATEGORIES)[number];

/** How recent a result must be. Only web and video results can be filtered by it (Brave has none for images). */
export const SEARCH_TIMES = ['any', 'day', 'week', 'month', 'year'] as const;
export type SearchTime = (typeof SEARCH_TIMES)[number];

/** The longest query Brave accepts (its `q` parameter allows 1–600 characters). */
export const MAX_SEARCH_QUERY_LENGTH = 600;

/** One website result: the page's title and its full address. Brave's description is deliberately not kept. */
export interface WebResult {
  readonly title: string;
  readonly url: string;
}

/** A saved page bookmark as the results page sees it: the address, and the name it's saved under. */
export interface SearchBookmark {
  readonly url: string;
  readonly title: string;
}

/** The image file types the Type filter offers, from the image address's extension. */
export const IMAGE_FORMATS = ['jpg', 'png', 'gif', 'webp', 'svg'] as const;
export type ImageFormat = (typeof IMAGE_FORMATS)[number];

/** One image result. */
export interface ImageResult {
  readonly title: string;
  /** Brave's resized copy (its image proxy), what the grid shows. */
  readonly thumbUrl: string;
  /** The original image file, what the viewer shows and Download saves. */
  readonly imageUrl: string;
  /** The page the image is on, what "Visit page" opens. */
  readonly pageUrl: string;
  /** The original's size in pixels, when Brave knows it (`null` otherwise: it then only shows under "Any size"). */
  readonly width: number | null;
  readonly height: number | null;
  /** The file type from `imageUrl`'s extension, or `null` when it has none the Type filter knows. */
  readonly format: ImageFormat | null;
}

/** One video result: what the grid's box shows (title, thumbnail, page address). */
export interface VideoResult {
  readonly title: string;
  readonly url: string;
  readonly thumbUrl: string | null;
}

/** A category's result type. */
export interface SearchResultByCategory {
  readonly web: WebResult;
  readonly images: ImageResult;
  readonly videos: VideoResult;
}

/** What one request returned: its results, and whether Load more can ask for more. */
export interface SearchBatch<T> {
  readonly items: readonly T[];
  readonly hasMore: boolean;
}

/**
 * Everything a results page has loaded for one category: every batch so far, in order (Load more appends one each
 * time). Held in RAM for the tab's last results page only (`SearchService`).
 */
export interface LoadedCategory<T> {
  readonly items: readonly T[];
  readonly hasMore: boolean;
  /** How many requests produced `items`: the next Load more is request number `pages`. */
  readonly pages: number;
}

/** Why a search couldn't be shown. The page words each one. */
export type SearchErrorReason =
  | 'no-key'
  | 'bad-key'
  | 'quota'
  | 'rate-limited'
  | 'not-in-plan'
  | 'network'
  | 'bad-response';

/** A category's answer to the page: what's loaded so far, or why nothing could be. */
export type SearchFetchResult<T> =
  | { readonly ok: true; readonly loaded: LoadedCategory<T> }
  | { readonly ok: false; readonly reason: SearchErrorReason };

/**
 * The month's search allowance, from Brave's response headers. `limit`/`remaining` are `null` when Brave reports no
 * request cap (a plan paid in credits reports `0` as its monthly limit); `exhausted` is then learned from a refused
 * request instead.
 */
export interface SearchQuota {
  readonly limit: number | null;
  readonly remaining: number | null;
  /** When the month's allowance starts over (ms since the epoch), or `null` if no response has said yet. */
  readonly resetsAt: number | null;
  /** Whether searches are refused until `resetsAt`: the address bar then sends text to Google instead. */
  readonly exhausted: boolean;
}

/** Where Search mode's text goes: Portalogia's own results page, or Google (the toolbar's Google button). */
export type SearchEngine = 'portalogia' | 'google';

/** What the address bar's text is taken as: only addresses, or searches too (the bar's URL/Search toggle). */
export type AddressMode = 'url' | 'search';

/**
 * The results page's address for a query.
 * @param query What was searched for (trimmed by the caller).
 * @param category The category to show first.
 */
export function searchPageUrl(query: string, category: SearchCategory = 'web'): string {
  const params = new URLSearchParams({ q: query, type: category });
  return `${SEARCH_PAGE_PREFIX}?${params.toString()}`;
}

/**
 * Reads a results page's own address back into its query and category.
 * @param url The page's address.
 * @returns The query and category, or `null` if it isn't a results page or names no (or an overlong) query.
 */
export function parseSearchPageUrl(url: string): { query: string; category: SearchCategory } | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (`${parsed.protocol}//${parsed.host}` !== SEARCH_PAGE_ORIGIN || (parsed.pathname !== '/' && parsed.pathname !== '')) {
    return null;
  }
  const query = (parsed.searchParams.get('q') ?? '').trim();
  if (!query || query.length > MAX_SEARCH_QUERY_LENGTH) {
    return null;
  }
  const type = parsed.searchParams.get('type') ?? 'web';
  if (!(SEARCH_CATEGORIES as readonly string[]).includes(type)) {
    return null;
  }
  return { query, category: type as SearchCategory };
}

/**
 * Whether a URL is a results page (any query): the address the chrome alone may open.
 * @param url Any address.
 */
export function isSearchPageUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    // Lowercased: Chromium lowercases a standard scheme's host, Node's URL doesn't — a block must catch both.
    return `${parsed.protocol}//${parsed.host}`.toLowerCase() === SEARCH_PAGE_ORIGIN;
  } catch {
    return false;
  }
}

/** The Size filter's buckets, from an image's longest side. */
export type ImageSize = 'any' | 'large' | 'medium' | 'icon';

/** The longest side, in pixels, an Icon can have. */
export const ICON_MAX_PX = 256;
/** The longest side, in pixels, from which an image counts as Large. */
export const LARGE_MIN_PX = 1024;

/**
 * Which Size bucket an image falls in.
 * @param width Its width in pixels, if known.
 * @param height Its height in pixels, if known.
 * @returns Its bucket, or `null` when its size isn't known.
 */
export function imageSizeOf(width: number | null, height: number | null): Exclude<ImageSize, 'any'> | null {
  if (width === null || height === null) {
    return null;
  }
  const longest = Math.max(width, height);
  if (longest <= ICON_MAX_PX) {
    return 'icon';
  }
  return longest >= LARGE_MIN_PX ? 'large' : 'medium';
}

/**
 * An image file's type from its address's extension (`.jpeg` counts as jpg).
 * @param url The image's address.
 * @returns Its type, or `null` when the address has no extension the Type filter knows.
 */
export function imageFormatOf(url: string): ImageFormat | null {
  let path: string;
  try {
    path = new URL(url).pathname.toLowerCase();
  } catch {
    return null;
  }
  const match = /\.([a-z0-9]+)$/.exec(path);
  const extension = match?.[1];
  if (extension === 'jpeg' || extension === 'jpg') {
    return 'jpg';
  }
  return (IMAGE_FORMATS as readonly string[]).includes(extension ?? '') ? (extension as ImageFormat) : null;
}

/**
 * Whether a result matches the filter bar's text: case-insensitive, anywhere in its title or address.
 * @param result The result's title and address.
 * @param filter What's typed in the filter bar; blank matches everything.
 */
export function matchesResultFilter(result: { readonly title: string; readonly url: string }, filter: string): boolean {
  const needle = filter.trim().toLowerCase();
  if (!needle) {
    return true;
  }
  return result.title.toLowerCase().includes(needle) || result.url.toLowerCase().includes(needle);
}
