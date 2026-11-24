// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { isIP } from 'node:net';
import { classifyAddress } from './publicAddress';

/**
 * Name endings that only ever mean a device on this computer or the local network: `localhost` (RFC 6761), mDNS's
 * `.local` (RFC 6762), the home-network zone `home.arpa` (RFC 8375), and the private suffixes routers and offices
 * commonly use.
 */
const LOCAL_NAME_SUFFIXES = ['localhost', 'local', 'home.arpa', 'lan', 'internal', 'intranet', 'corp', 'home'];

/**
 * Whether a host name only makes sense inside the local network: one of `LOCAL_NAME_SUFFIXES`, or a single label with
 * no dot at all (`router`, `nas`), which public DNS never answers.
 * @param name A host name, not an IP address.
 */
function isLocalName(name: string): boolean {
  const lower = name.toLowerCase().replace(/\.$/, '');
  if (!lower.includes('.')) {
    return true;
  }
  return LOCAL_NAME_SUFFIXES.some((suffix) => lower === suffix || lower.endsWith(`.${suffix}`));
}

/**
 * The link the trace view's Open button may open for one of the page's hosts, or `null` when it mustn't open one.
 *
 * Refused: a host on this computer or the local network, judged by its name, by an IP literal's own address, and by
 * every address the page actually reached it at (a public-looking name that answered from inside the network is
 * still a local device). Allowed hosts always open over https: a host the page only reached over plain http opens at
 * `https://` on the default port, and simply fails to load if it has no https, rather than dropping to an unencrypted
 * connection.
 * @param origin Where the page reached the host (`SiteRequestLog`'s `origin`), e.g. `http://cdn.example:8080`.
 * @param addresses Every address the page's requests to it reached.
 * @returns The link, with a trailing slash, or `null`.
 */
export function openableHostLink(origin: string, addresses: readonly string[]): string | null {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return null;
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) ? classifyAddress(host) !== 'public' : isLocalName(host)) {
    return null;
  }
  if (addresses.some((address) => classifyAddress(address.replace(/^\[|\]$/g, '')) !== 'public')) {
    return null;
  }
  if (url.protocol === 'http:') {
    url.protocol = 'https:';
    // An http port means nothing for https: the default one is the only sensible guess.
    url.port = '';
  }
  return `${url.origin}/`;
}
