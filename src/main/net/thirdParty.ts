// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-23

import { getDomain } from 'tldts-experimental';

/**
 * A web address's site: its registrable domain ("news.example.co.uk" → "example.co.uk"), or its host when it has
 * none (an IP address, `localhost`).
 * @param url The address.
 * @returns The site, or `null` for an address that isn't http(s).
 */
export function siteOf(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  return getDomain(host, { allowPrivateDomains: true }) ?? host;
}

/**
 * Whether a request is third-party: made by a page for an address on another site. A request with no page to compare
 * against (a page being opened, the app's own requests) is never third-party.
 * @param requestUrl The request's address.
 * @param pageUrl The address of the page in the tab, the top frame.
 */
export function isThirdParty(requestUrl: string, pageUrl: string | undefined): boolean {
  if (!pageUrl) {
    return false;
  }
  const page = siteOf(pageUrl);
  const request = siteOf(requestUrl);
  return page !== null && request !== null && page !== request;
}

/**
 * Whether a host is a listed site or under one ("mail.example.com" is under "example.com").
 * @param host The host.
 * @param sites The listed sites, lower case.
 */
export function isUnderSite(host: string, sites: readonly string[]): boolean {
  const lower = host.toLowerCase().replace(/^\./, '');
  return sites.some((site) => lower === site || lower.endsWith(`.${site}`));
}
