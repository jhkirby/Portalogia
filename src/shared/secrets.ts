// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

/** The longest name, source and secret that can be kept (the update's caps, see `secretUpdateRequestSchema`). */
export const MAX_SECRET_NAME_CHARS = 200;
export const MAX_SECRET_SOURCE_CHARS = 2048;
export const MAX_SECRET_VALUE_CHARS = 1024;
/** The longest element description a page may report (`tabSecrets.ts` builds it; it's a CSS selector). */
export const MAX_SECRET_ELEMENT_CHARS = 512;

/**
 * Where a secret is kept for: the page's origin and path, without its query
 * or fragment (a login page's address often carries a one-time token or a
 * redirect there, which would only make the same page look like another).
 * @param url The page's address.
 * @returns The source, or `null` for anything but an http(s) address.
 */
export function secretSourceOf(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }
  return `${parsed.origin}${parsed.pathname}`;
}

/**
 * The origin a source belongs to: what decides which pages a secret is filled into.
 * @param source A secret's source (or any http(s) address).
 * @returns `https://host[:port]`, or `null` for anything but an http(s) address.
 */
export function secretOriginOf(source: string): string | null {
  try {
    const parsed = new URL(source);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.origin : null;
  } catch {
    return null;
  }
}

/**
 * A page's path as secrets are matched by it: without a trailing `/`, so `/login` and `/login/` are one page; the
 * site's root stays `/`.
 * @param path A URL's path.
 */
export function secretPathOf(path: string): string {
  const trimmed = path.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

/**
 * Whether a secret saved for one page is for another (SEC-005): the same origin and path, ignoring a trailing `/`.
 * A secret saved for `example.com/login` is never filled into another page of the site.
 * @param source The secret's source (origin and path, as `secretSourceOf` keeps it).
 * @param page The page's own source.
 */
export function isSamePage(source: string, page: string): boolean {
  try {
    const a = new URL(source);
    const b = new URL(page);
    return a.origin === b.origin && secretPathOf(a.pathname) === secretPathOf(b.pathname);
  } catch {
    return false;
  }
}

/** Host names that never leave this computer, so a plain `http:` page there can't be read or changed on the way. */
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Whether a page may be filled with its saved secrets: `https:` only (SEC-005). A plain `http:` page can be read and
 * rewritten by anyone on the network between, who would be handed what's filled in; one on this computer can't.
 * @param origin The page's origin.
 */
export function isFillableOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return url.protocol === 'https:' || (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname));
  } catch {
    return false;
  }
}
