// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import type { AddressClass } from '@shared/trace';

/**
 * Which addresses count as "somewhere public", shared by everything main reaches out to on a page's or note's
 * behalf: a note's web pictures (`MarkdownVault.fetchWebImageDataUrl`) and site tracing (`TraceRunner`). Fetching
 * or probing from main would otherwise let a page or note reach services only reachable from where the user sits:
 * this computer, the local network, link-local (including cloud metadata at 169.254.169.254) and other non-public
 * ranges.
 */

/** Finds every address a host name stands for; injectable so tests needn't use real DNS. */
export type HostResolver = (host: string) => Promise<readonly string[]>;

/** Every address the system resolves a host to. */
export const resolveWithDns: HostResolver = async (host) =>
  (await lookup(host, { all: true })).map((entry) => entry.address);

/** One class's ranges, IPv4 and IPv6. */
type Ranges = { readonly v4: readonly (readonly [string, number])[]; readonly v6: readonly (readonly [string, number])[] };

/**
 * The non-public classes, most specific first, so an address gets the name that best says why it isn't public.
 * No `::ffff:0:0/96` rule: `BlockList` checks IPv4 addresses against IPv4-mapped rules too, so it would block every
 * IPv4 address. Mapped addresses are unwrapped to IPv4 instead (see `unmapIpv4`).
 */
const CLASS_RANGES: readonly (readonly [Exclude<AddressClass, 'public'>, Ranges])[] = [
  ['loopback', { v4: [['127.0.0.0', 8]], v6: [['::1', 128]] }],
  ['link-local', { v4: [['169.254.0.0', 16]], v6: [['fe80::', 10]] }],
  ['cgnat', { v4: [['100.64.0.0', 10]], v6: [] }],
  [
    'private',
    {
      v4: [
        ['10.0.0.0', 8],
        ['172.16.0.0', 12],
        ['192.168.0.0', 16],
      ],
      // fec0::/10 is IPv6's old site-local range: deprecated (RFC 3879), but still a network's own addresses.
      v6: [
        ['fc00::', 7],
        ['fec0::', 10],
      ],
    },
  ],
  ['multicast', { v4: [['224.0.0.0', 4]], v6: [['ff00::', 8]] }],
  [
    'reserved',
    {
      // The documentation ranges (RFC 5737, RFC 3849) never belong to a real server, and the 6to4 relay anycast
      // (RFC 7526) is retired.
      v4: [
        ['0.0.0.0', 8],
        ['192.0.0.0', 24],
        ['192.0.2.0', 24],
        ['192.88.99.0', 24],
        ['198.18.0.0', 15],
        ['198.51.100.0', 24],
        ['203.0.113.0', 24],
        ['240.0.0.0', 4],
      ],
      // The ranges with an IPv4 address inside them, which could stand for one on the local network: NAT64, both the
      // well-known prefix and the local-use one (RFC 6052, RFC 8215), Teredo (RFC 4380) and 6to4 (RFC 3056). Then
      // discard-only (RFC 6666) and documentation (RFC 3849). None is a real site's own address.
      v6: [
        ['::', 128],
        ['64:ff9b::', 96],
        ['64:ff9b:1::', 48],
        ['2001::', 32],
        ['2002::', 16],
        ['100::', 64],
        ['2001:db8::', 32],
      ],
    },
  ],
];

const CLASS_LISTS: readonly (readonly [Exclude<AddressClass, 'public'>, BlockList])[] = CLASS_RANGES.map(
  ([name, ranges]) => {
    const list = new BlockList();
    for (const [network, prefix] of ranges.v4) {
      list.addSubnet(network, prefix, 'ipv4');
    }
    for (const [network, prefix] of ranges.v6) {
      list.addSubnet(network, prefix, 'ipv6');
    }
    return [name, list] as const;
  },
);

/**
 * The IPv4 address inside an IPv4-mapped IPv6 one, in either spelling: `::ffff:127.0.0.1`, or `::ffff:7f00:1` as the
 * `URL` parser normalizes it.
 * @param address An IPv6 address.
 * @returns The IPv4 address, or `null` if it isn't a mapped one.
 */
export function unmapIpv4(address: string): string | null {
  const dotted = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  if (dotted) {
    return dotted;
  }
  const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(address);
  if (!hex) {
    return null;
  }
  const high = Number.parseInt(hex[1]!, 16);
  const low = Number.parseInt(hex[2]!, 16);
  return `${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`;
}

/**
 * What kind of address this is. IPv4-mapped IPv6 is judged as the IPv4 address it carries. Anything that isn't an
 * IP address at all counts as `reserved`, so a caller can never mistake it for public.
 * @param address An IPv4 or IPv6 address, without brackets.
 */
export function classifyAddress(address: string): AddressClass {
  const family = isIP(address);
  if (family === 0) {
    return 'reserved';
  }
  const ipv4 = family === 4 ? address : unmapIpv4(address);
  const [checked, type] = ipv4 !== null ? [ipv4, 'ipv4' as const] : [address, 'ipv6' as const];
  for (const [name, list] of CLASS_LISTS) {
    if (list.check(checked, type)) {
      return name;
    }
  }
  return 'public';
}

/** What `resolvePublicAddresses` found. */
export type PublicResolution =
  | { readonly ok: true; readonly addresses: readonly string[] }
  | { readonly ok: false; readonly reason: 'unresolved' }
  | { readonly ok: false; readonly reason: 'non-public'; readonly address: string; readonly addressClass: AddressClass };

/**
 * Resolves a host once and checks every address it stands for. A host with even one non-public address is refused:
 * a name that also points inside the network is not one to reach out to. An IP literal is checked as itself.
 * @param host A host name or IP literal (brackets around IPv6 are allowed).
 * @param resolveHost Resolves a host name.
 */
export async function resolvePublicAddresses(
  host: string,
  resolveHost: HostResolver = resolveWithDns,
): Promise<PublicResolution> {
  const bare = host.replace(/^\[|\]$/g, '');
  let addresses: readonly string[];
  try {
    addresses = isIP(bare) ? [bare] : await resolveHost(bare);
  } catch {
    return { ok: false, reason: 'unresolved' };
  }
  if (addresses.length === 0) {
    return { ok: false, reason: 'unresolved' };
  }
  for (const address of addresses) {
    const addressClass = classifyAddress(address);
    if (addressClass !== 'public') {
      return { ok: false, reason: 'non-public', address, addressClass };
    }
  }
  return { ok: true, addresses };
}
