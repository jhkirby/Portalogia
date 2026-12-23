// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

import { LOCAL_PAGE_SCHEME, PORTALOGIA_SCHEME, SEARCH_URL_TEMPLATE } from '@shared/constants';
import { MAX_SEARCH_QUERY_LENGTH, searchPageUrl, type AddressMode, type SearchEngine } from '@shared/search';

/** Schemes a tab is ever allowed to navigate to. Everything else is refused. */
const ALLOWED_NAVIGATION_SCHEMES = new Set(['http:', 'https:', 'about:', `${PORTALOGIA_SCHEME}:`]);

/**
 * Builds the candidate URL `normalizeUrlOrSearch`/`looksLikeUrl` would
 * navigate to for some free-text input, adding a `https://` prefix first if
 * no scheme was typed. Doesn't validate it — callers do that.
 * @param trimmed Already-trimmed address bar text.
 */
function buildCandidateUrl(trimmed: string): string {
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed);
  return hasScheme ? trimmed : `https://${trimmed}`;
}

/**
 * Decides whether free-text input should be treated as a URL to navigate to
 * (true) or a search query (false). Portalogia's own `portalogia:` pages always count
 * as a URL; anything else must parse and have a host that looks real
 * (a dot-separated domain, or `localhost`).
 * @param input Raw text typed into the address bar.
 */
export function looksLikeUrl(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) {
    return false;
  }

  try {
    const url = new URL(buildCandidateUrl(trimmed));
    if (url.protocol === `${PORTALOGIA_SCHEME}:`) {
      return true;
    }
    return url.hostname === 'localhost' || /\.[a-z]{2,}$/i.test(url.hostname);
  } catch {
    return false;
  }
}

/**
 * Turns free-text address bar input into a navigable URL: passes through
 * anything `looksLikeUrl` accepts (adding a `https://` prefix first if no
 * scheme was typed), and falls back to a search query for anything that
 * doesn't look like a host. Pure and deterministic so it can be unit-tested
 * without Electron.
 * @param input Raw text typed into the address bar.
 * @returns A URL string safe to pass to `navigate`.
 */
export function normalizeUrlOrSearch(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) {
    return 'about:blank';
  }

  if (looksLikeUrl(trimmed)) {
    return new URL(buildCandidateUrl(trimmed)).toString();
  }

  return `${SEARCH_URL_TEMPLATE}${encodeURIComponent(trimmed)}`;
}

/** What the address bar's text resolves to (`resolveAddressInput`). */
export type AddressResolution =
  | { readonly kind: 'url'; readonly url: string }
  | { readonly kind: 'search'; readonly url: string }
  | { readonly kind: 'reject' };

/**
 * Decides what pressing Enter in the address bar does, given its URL/Search mode and where searches go. Anything
 * that looks like an address opens it, in either mode. Other text is refused in URL mode (the bar shows a hint), and
 * in Search mode becomes a search: Portalogia's results page, or Google when the toolbar's Google button is on (or
 * the month's searches have run out, which main resolves as Search mode with Google).
 * @param input Raw text typed into the address bar.
 * @param mode The bar's mode for this tab.
 * @param engine Where Search mode's text goes.
 */
export function resolveAddressInput(input: string, mode: AddressMode, engine: SearchEngine): AddressResolution {
  const trimmed = input.trim();
  if (!trimmed) {
    return { kind: 'reject' };
  }
  if (looksLikeUrl(trimmed)) {
    return { kind: 'url', url: new URL(buildCandidateUrl(trimmed)).toString() };
  }
  if (mode === 'url') {
    return { kind: 'reject' };
  }
  if (engine === 'google') {
    return { kind: 'search', url: `${SEARCH_URL_TEMPLATE}${encodeURIComponent(trimmed)}` };
  }
  return { kind: 'search', url: searchPageUrl(trimmed.slice(0, MAX_SEARCH_QUERY_LENGTH)) };
}

/**
 * Re-validates a URL a tab is about to be told to load. Called on the main
 * process side of the IPC boundary too, since the renderer is treated as
 * untrusted — a compromised renderer must not be able to make a tab load a
 * `file:` or `javascript:` URL.
 * @param url The URL to check.
 * @returns True if the URL's scheme is one tabs are allowed to load.
 */
export function isNavigableUrl(url: string): boolean {
  try {
    return ALLOWED_NAVIGATION_SCHEMES.has(new URL(url).protocol);
  } catch {
    return false;
  }
}

/**
 * Whether an address is a page opened from the computer (`LOCAL_PAGE_SCHEME`). Such an address is never navigable
 * from outside: only "Open web page" loads one, and only the page itself may go to another page of its own folder.
 * @param url Any address.
 */
export function isLocalPageUrl(url: string | undefined): boolean {
  return url?.startsWith(`${LOCAL_PAGE_SCHEME}:`) ?? false;
}

/**
 * The site name to show for a page in the address bar's idle bubble: its
 * hostname without a leading `www.` (`https://www.slack.com/x` → `slack.com`).
 * Only web pages (`http`/`https`) have one — the app's own pages, blank input,
 * and anything unparseable return `null`.
 * @param url The page's full URL.
 */
export function domainOfUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.hostname.replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}
