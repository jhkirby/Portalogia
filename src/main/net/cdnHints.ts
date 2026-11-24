// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import type { CdnHint } from '@shared/trace';

/**
 * Networks that mostly serve other sites' content from servers near the visitor. A trace to a site on one of them
 * ends at that nearest server, not at the site's origin, which the trace page says.
 */
const CDN_NETWORKS: Readonly<Record<number, string>> = {
  13335: 'Cloudflare',
  20940: 'Akamai',
  16625: 'Akamai',
  54113: 'Fastly',
  15169: 'Google',
  8075: 'Microsoft',
  16509: 'Amazon (may be CloudFront)',
};

/** Response headers that name the CDN that answered, checked in order. */
const HEADER_RULES: readonly { readonly header: string; readonly matches: (value: string) => boolean; readonly name: string }[] = [
  { header: 'cf-ray', matches: () => true, name: 'Cloudflare' },
  { header: 'server', matches: (value) => /cloudflare/i.test(value), name: 'Cloudflare' },
  { header: 'x-amz-cf-id', matches: () => true, name: 'Amazon CloudFront' },
  { header: 'via', matches: (value) => /cloudfront/i.test(value), name: 'Amazon CloudFront' },
  { header: 'x-served-by', matches: (value) => /cache-/i.test(value), name: 'Fastly' },
  { header: 'via', matches: (value) => /varnish|fastly/i.test(value), name: 'Fastly' },
  { header: 'server', matches: (value) => /akamai/i.test(value), name: 'Akamai' },
  { header: 'x-cache', matches: (value) => /akamai/i.test(value), name: 'Akamai' },
];

/** The headers `SiteRequestLog` keeps for this, lower-cased. */
export const CDN_HEADER_NAMES: readonly string[] = [...new Set(HEADER_RULES.map((rule) => rule.header))];

/**
 * Guesses whether a host is served by a CDN: first from its response headers (the most direct evidence), then from
 * the network its address belongs to.
 * @param headers The host's kept response headers, names lower-cased.
 * @param asn The network the host's address belongs to, if known.
 * @param org That network's name, for the evidence line.
 * @returns The CDN and the evidence, or `null`.
 */
export function guessCdn(
  headers: Readonly<Record<string, string>>,
  asn: number | null,
  org: string | null = null,
): CdnHint | null {
  for (const rule of HEADER_RULES) {
    const value = headers[rule.header];
    if (value !== undefined && rule.matches(value)) {
      return { name: rule.name, evidence: `response header ${rule.header}: ${value}` };
    }
  }
  if (asn !== null) {
    const name = CDN_NETWORKS[asn];
    if (name) {
      return { name, evidence: `network AS${asn}${org ? ` (${org})` : ''}` };
    }
  }
  return null;
}
