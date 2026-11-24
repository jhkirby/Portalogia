// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { test, expect } from '@playwright/test';
import { classifyAddress, resolvePublicAddresses, unmapIpv4 } from '../../src/main/net/publicAddress';

test.describe('classifyAddress', () => {
  const cases: readonly (readonly [string, string])[] = [
    ['8.8.8.8', 'public'],
    ['2606:4700::1111', 'public'],
    ['127.0.0.1', 'loopback'],
    ['::1', 'loopback'],
    ['10.1.2.3', 'private'],
    ['172.16.0.1', 'private'],
    ['172.31.255.255', 'private'],
    ['172.32.0.1', 'public'],
    ['192.168.1.1', 'private'],
    ['fd12:3456::1', 'private'],
    ['169.254.169.254', 'link-local'],
    ['fe80::1', 'link-local'],
    ['100.64.0.1', 'cgnat'],
    ['224.0.0.1', 'multicast'],
    ['ff02::1', 'multicast'],
    ['0.0.0.0', 'reserved'],
    ['::', 'reserved'],
    ['240.0.0.1', 'reserved'],
    ['198.18.0.1', 'reserved'],
    // The documentation and retired ranges.
    ['192.0.2.10', 'reserved'],
    ['198.51.100.7', 'reserved'],
    ['203.0.113.9', 'reserved'],
    ['192.88.99.1', 'reserved'],
    ['2001:db8::1', 'reserved'],
    ['100::1', 'reserved'],
    // IPv6 that carries an IPv4 address (here 192.168.1.1, or 10.0.0.1 for local NAT64) is never taken as public.
    ['2002:c0a8:101::1', 'reserved'],
    ['2001:0:4136:e378:8000:63bf:3fff:fdd2', 'reserved'],
    ['64:ff9b:1::a00:1', 'reserved'],
    // IPv6's old site-local range is still a network's own.
    ['fec0::1', 'private'],
    // Neighbours of the new ranges stay public.
    ['192.0.3.1', 'public'],
    ['203.0.114.1', 'public'],
    ['2003::1', 'public'],
    ['2001:4860:4860::8888', 'public'],
  ];
  for (const [address, expected] of cases) {
    test(`${address} is ${expected}`, () => {
      expect(classifyAddress(address)).toBe(expected);
    });
  }

  test('IPv4-mapped IPv6 is judged as the IPv4 address it carries, in either spelling', () => {
    expect(classifyAddress('::ffff:127.0.0.1')).toBe('loopback');
    expect(classifyAddress('::ffff:7f00:1')).toBe('loopback');
    expect(classifyAddress('::ffff:8.8.8.8')).toBe('public');
    expect(unmapIpv4('::ffff:c0a8:101')).toBe('192.168.1.1');
  });

  test('anything that is not an IP address is never public', () => {
    expect(classifyAddress('example.com')).toBe('reserved');
    expect(classifyAddress('')).toBe('reserved');
    expect(classifyAddress('999.1.1.1')).toBe('reserved');
  });
});

test.describe('resolvePublicAddresses', () => {
  test('a name resolving only to public addresses is allowed, with them', async () => {
    const result = await resolvePublicAddresses('example.com', async () => ['93.184.215.14', '2606:2800::1']);
    expect(result).toEqual({ ok: true, addresses: ['93.184.215.14', '2606:2800::1'] });
  });

  test('a name with even one private address is refused, naming it', async () => {
    const result = await resolvePublicAddresses('rebind.example', async () => ['93.184.215.14', '192.168.0.5']);
    expect(result).toEqual({ ok: false, reason: 'non-public', address: '192.168.0.5', addressClass: 'private' });
  });

  test('a name that does not resolve, or resolves to nothing, is refused', async () => {
    expect(await resolvePublicAddresses('nope.invalid', async () => Promise.reject(new Error('ENOTFOUND')))).toEqual({
      ok: false,
      reason: 'unresolved',
    });
    expect(await resolvePublicAddresses('empty.example', async () => [])).toEqual({ ok: false, reason: 'unresolved' });
  });

  test('an IP literal is checked as itself, without a lookup', async () => {
    let looked = false;
    const resolver = async (): Promise<string[]> => {
      looked = true;
      return ['8.8.8.8'];
    };
    expect((await resolvePublicAddresses('127.0.0.1', resolver)).ok).toBe(false);
    expect((await resolvePublicAddresses('[::1]', resolver)).ok).toBe(false);
    expect(await resolvePublicAddresses('1.1.1.1', resolver)).toEqual({ ok: true, addresses: ['1.1.1.1'] });
    expect(looked).toBe(false);
  });
});
