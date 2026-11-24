// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import { GeoLookup } from '../../src/main/net/GeoLookup';
import { guessCdn } from '../../src/main/net/cdnHints';

const GEO_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../../resources/geo');

test.describe('GeoLookup (bundled databases)', () => {
  const geo = new GeoLookup(GEO_DIR);

  test('locates well-known public addresses by country and network', () => {
    expect(geo.lookup('8.8.8.8')).toMatchObject({ countryCode: 'US', asn: 15169 });
    expect(geo.lookup('1.1.1.1')?.asn).toBe(13335);
    expect(geo.lookup('2606:4700::1111')?.asn).toBe(13335);
  });

  test('never looks up a private or loopback address', () => {
    expect(geo.lookup('192.168.1.1')).toBeNull();
    expect(geo.lookup('127.0.0.1')).toBeNull();
    expect(geo.lookup('fe80::1')).toBeNull();
  });

  test('names its edition by month and year', () => {
    expect(geo.edition()).toMatch(/^[A-Z][a-z]+ \d{4}$/);
  });

  test('a missing database leaves lookups empty rather than throwing', () => {
    const missing = new GeoLookup(resolve(GEO_DIR, 'nowhere'));
    expect(missing.lookup('8.8.8.8')).toBeNull();
    expect(missing.edition()).toBeNull();
  });
});

test.describe('guessCdn', () => {
  test('response headers win over the network', () => {
    expect(guessCdn({ 'cf-ray': '8abc-IAD' }, 15169)).toEqual({ name: 'Cloudflare', evidence: 'response header cf-ray: 8abc-IAD' });
    expect(guessCdn({ 'x-amz-cf-id': 'abc' }, null)?.name).toBe('Amazon CloudFront');
    expect(guessCdn({ via: '1.1 varnish' }, null)?.name).toBe('Fastly');
    expect(guessCdn({ 'x-served-by': 'cache-iad-123' }, null)?.name).toBe('Fastly');
    expect(guessCdn({ server: 'AkamaiGHost' }, null)?.name).toBe('Akamai');
  });

  test('falls back to well-known CDN networks', () => {
    expect(guessCdn({}, 13335, 'Cloudflare, Inc.')).toEqual({ name: 'Cloudflare', evidence: 'network AS13335 (Cloudflare, Inc.)' });
    expect(guessCdn({}, 16509)?.name).toBe('Amazon (may be CloudFront)');
  });

  test('no evidence, no CDN', () => {
    expect(guessCdn({ server: 'nginx' }, 64512)).toBeNull();
    expect(guessCdn({}, null)).toBeNull();
  });
});
