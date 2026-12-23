// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { isThirdParty, isUnderSite, siteOf } from '../../src/main/net/thirdParty';
import { findCity, sitePermissionRule } from '../../src/main/settings/privacyRules';
import { SitePermissionStore } from '../../src/main/settings/SitePermissionStore';
import { WeatherMonitor, type Fetcher } from '../../src/main/platform/WeatherMonitor';
import { siteFromInput } from '../../src/renderer/components/SettingsControls/SiteList';
import { weatherTurn } from '../../src/renderer/hooks/useSystemStatus';
import { privacySchema } from '../../src/shared/settings';

test.describe('third-party cookies', () => {
  test('a site is its registrable domain, public suffixes included', () => {
    expect(siteOf('https://news.example.co.uk/a')).toBe('example.co.uk');
    expect(siteOf('https://www.example.com')).toBe('example.com');
    expect(siteOf('http://localhost:5173/x')).toBe('localhost');
    expect(siteOf('http://127.0.0.1/')).toBe('127.0.0.1');
    expect(siteOf('portalogia://home')).toBeNull();
    expect(siteOf('not a url')).toBeNull();
  });

  test('same-site requests are first-party, other sites third-party', () => {
    expect(isThirdParty('https://cdn.example.com/a.js', 'https://www.example.com/')).toBe(false);
    expect(isThirdParty('https://tracker.net/pixel', 'https://www.example.com/')).toBe(true);
    // Two sites under one public suffix are different sites.
    expect(isThirdParty('https://b.github.io/', 'https://a.github.io/')).toBe(true);
    expect(isThirdParty('https://example.co.uk/', 'https://shop.example.co.uk/')).toBe(false);
  });

  test('no page to compare with, or an app page, is never third-party', () => {
    expect(isThirdParty('https://tracker.net/', undefined)).toBe(false);
    expect(isThirdParty('https://tracker.net/', '')).toBe(false);
    expect(isThirdParty('https://tracker.net/', 'portalogia://home')).toBe(false);
  });

  test('a listed site covers its subdomains, and only them', () => {
    expect(isUnderSite('mail.example.com', ['example.com'])).toBe(true);
    expect(isUnderSite('.example.com', ['example.com'])).toBe(true);
    expect(isUnderSite('notexample.com', ['example.com'])).toBe(false);
  });

  test('a typed site becomes a bare host', () => {
    expect(siteFromInput('https://www.Example.com/path?q=1')).toBe('example.com');
    expect(siteFromInput('  mail.example.com ')).toBe('mail.example.com');
    expect(siteFromInput('localhost')).toBe('localhost');
    expect(siteFromInput('nodot')).toBeNull();
    expect(siteFromInput('')).toBeNull();
    expect(siteFromInput('exa mple.com')).toBeNull();
  });
});

test.describe('site permissions', () => {
  const allowAll = (): boolean => true;

  test('a grant is recorded, listed newest first, and a repeat only updates its time', () => {
    let now = 1;
    const store = new SitePermissionStore(join(mkdtempSync(join(tmpdir(), 'perm-')), 'p.json'), () => now);
    const rule = sitePermissionRule(allowAll, store);
    expect(rule('fullscreen', 'https://video.example/watch', true)).toBe(true);
    now = 2;
    expect(rule('clipboard-sanitized-write', 'https://docs.example/', true)).toBe(true);
    now = 3;
    rule('fullscreen', 'https://video.example/other', true);
    expect(store.list().map((entry) => [entry.origin, entry.grantedAt])).toEqual([
      ['https://video.example', 3],
      ['https://docs.example', 2],
    ]);
  });

  test('a check records nothing; an app page is allowed but never listed', () => {
    const store = new SitePermissionStore(join(mkdtempSync(join(tmpdir(), 'perm-')), 'p.json'));
    const rule = sitePermissionRule(allowAll, store);
    expect(rule('fullscreen', 'https://a.example/', false)).toBe(true);
    expect(rule('fullscreen', 'portalogia-app://pages/x.html', true)).toBe(true);
    expect(store.list()).toEqual([]);
  });

  test('a revoked permission is refused from then on, and survives a restart', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'perm-')), 'p.json');
    const store = new SitePermissionStore(file);
    const rule = sitePermissionRule(allowAll, store);
    rule('fullscreen', 'https://video.example/', true);
    store.revoke('https://video.example', 'fullscreen');
    expect(store.list()).toEqual([]);
    expect(rule('fullscreen', 'https://video.example/again', true)).toBe(false);
    // Another permission, or another site, is unaffected.
    expect(rule('clipboard-sanitized-write', 'https://video.example/', true)).toBe(true);
    expect(rule('fullscreen', 'https://other.example/', true)).toBe(true);
    store.flush();
    const reopened = sitePermissionRule(allowAll, new SitePermissionStore(file));
    expect(reopened('fullscreen', 'https://video.example/', true)).toBe(false);
  });

  test("the app's own rule still decides first", () => {
    const store = new SitePermissionStore(join(mkdtempSync(join(tmpdir(), 'perm-')), 'p.json'));
    const rule = sitePermissionRule((permission) => permission === 'fullscreen', store);
    expect(rule('media', 'https://a.example/', true)).toBe(false);
    expect(store.list()).toEqual([]);
  });
});

/** Answers by URL prefix and records what was asked. */
function fakeNetwork(routes: Record<string, unknown>, requested: string[]): Fetcher {
  return async (url) => {
    requested.push(url);
    const key = Object.keys(routes).find((prefix) => url.startsWith(prefix));
    const body = key === undefined ? undefined : routes[key];
    return { ok: body !== undefined, json: async () => body };
  };
}

test.describe('weather cities (SEC-024)', () => {
  test('with cities set, each is asked about and the IP address never is', async () => {
    const requested: string[] = [];
    const monitor = new WeatherMonitor(
      () => {},
      fakeNetwork({ 'https://api.open-meteo.com/': { current: { temperature_2m: 50.4 } } }, requested),
    );
    monitor.setPlaces([
      { name: 'Lafayette, Indiana, United States', latitude: 40.4, longitude: -86.9 },
      { name: 'Oslo, Norway', latitude: 59.9, longitude: 10.7 },
    ]);
    expect(await monitor.refresh()).toBe(true);
    expect(requested.some((url) => url.includes('ipapi') || url.includes('ipwho'))).toBe(false);
    expect(requested.filter((url) => url.startsWith('https://api.open-meteo.com/'))).toHaveLength(2);
    expect(monitor.current.readings.map((reading) => reading.place)).toEqual([
      'Lafayette, Indiana, United States',
      'Oslo, Norway',
    ]);
    expect(monitor.current.temperatureF).toBe(50);
  });

  test('clear forgets the readings', async () => {
    const monitor = new WeatherMonitor(
      () => {},
      fakeNetwork({ 'https://api.open-meteo.com/': { current: { temperature_2m: 50 } } }, []),
    );
    monitor.setPlaces([{ name: 'Oslo', latitude: 59.9, longitude: 10.7 }]);
    await monitor.refresh();
    monitor.clear();
    expect(monitor.current).toEqual({ temperatureF: null, readings: [] });
  });

  test('a city search lists places with their region and country, and none for no match', async () => {
    const requested: string[] = [];
    const matches = await findCity(
      'Lafayette',
      fakeNetwork(
        {
          'https://geocoding-api.open-meteo.com/v1/search?name=Lafayette': {
            results: [
              { name: 'Lafayette', admin1: 'Indiana', country: 'United States', latitude: 40.4, longitude: -86.9 },
              { name: 'Lafayette', admin1: 'Louisiana', country: 'United States', latitude: 30.2, longitude: -92 },
              { name: 'Broken', latitude: 'north' },
            ],
          },
        },
        requested,
      ),
    );
    expect(matches.map((match) => match.name)).toEqual([
      'Lafayette, Indiana, United States',
      'Lafayette, Louisiana, United States',
    ]);
    expect(await findCity('Nowhere', fakeNetwork({ 'https://geocoding-api': {} }, []))).toEqual([]);
    await expect(findCity('Down', fakeNetwork({}, []))).rejects.toThrow();
  });

  test('the titlebar takes each city, and each unit, in turn', () => {
    const readings = [
      { place: 'A', temperatureF: 50 },
      { place: 'B', temperatureF: 60 },
    ];
    // No rotation: the first city, in the default unit, always.
    expect(weatherTurn(readings, 'C', 0, 12345)).toEqual({ reading: readings[0], unit: 'C' });
    // Rotating: only the units take turns, from the default one; the city stays the first.
    const seen = [0, 10, 20, 30, 39].map((seconds) => {
      const turn = weatherTurn(readings, 'C', 10, seconds);
      return `${turn.reading?.place}${turn.unit}`;
    });
    expect(seen).toEqual(['AC', 'AK', 'AF', 'AC', 'AC']);
    expect(weatherTurn(readings, 'F', 10, 10).unit).toBe('C');
    expect(weatherTurn([], 'F', 10, 5).reading).toBeNull();
  });

  test('rotation is one switch; an interval saved as 0 (the old No Rotation) falls back to 10 seconds', () => {
    expect(privacySchema.parse({})).toMatchObject({ weatherRotate: true, weatherRotateSeconds: 10 });
    const old = privacySchema.parse({ weatherRotateSeconds: 0, weatherRotateUnits: false });
    expect(old).toMatchObject({ weatherRotate: true, weatherRotateSeconds: 10 });
    expect(old).not.toHaveProperty('weatherRotateUnits');
    expect(privacySchema.parse({ weatherRotate: false, weatherRotateSeconds: 30 })).toMatchObject({
      weatherRotate: false,
      weatherRotateSeconds: 30,
    });
  });
});
