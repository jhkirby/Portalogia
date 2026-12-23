// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-23

import type { CityMatch } from '@shared/ipc-contract';
import type { Fetcher } from '../platform/WeatherMonitor';
import type { SitePermissionStore } from './SitePermissionStore';

// Privacy's rules that need no Electron (`PrivacySettings.ts` wires them up), so unit tests can reach them.

/** Open-Meteo's free place search: the same service the forecast comes from, no key needed (Assumption G). */
const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
/** The most places a search offers. */
const CITY_MATCHES = 6;

/**
 * Looks a typed city up with Open-Meteo's geocoding.
 * @param query What was typed.
 * @param fetcher Fetches a URL as JSON.
 * @returns The places it matched, best first; empty if none.
 */
export async function findCity(query: string, fetcher: Fetcher): Promise<CityMatch[]> {
  const url = `${GEOCODING_URL}?name=${encodeURIComponent(query)}&count=${CITY_MATCHES}&language=en&format=json`;
  const response = await fetcher(url);
  if (!response.ok) {
    throw new Error('The place search did not answer');
  }
  const body: unknown = await response.json();
  const results = typeof body === 'object' && body !== null ? (body as Record<string, unknown>)['results'] : null;
  if (!Array.isArray(results)) {
    return [];
  }
  const matches: CityMatch[] = [];
  for (const result of results as unknown[]) {
    if (typeof result !== 'object' || result === null) {
      continue;
    }
    const fields = result as Record<string, unknown>;
    const { latitude, longitude } = fields;
    const parts = [fields['name'], fields['admin1'], fields['country']].filter(
      (part): part is string => typeof part === 'string' && part.trim() !== '',
    );
    if (typeof latitude === 'number' && typeof longitude === 'number' && parts.length > 0) {
      matches.push({ name: [...new Set(parts)].join(', ').slice(0, 120), latitude, longitude });
    }
  }
  return matches;
}

/**
 * Wraps the session's permission rule with Privacy → Site permissions: each grant is noted for the list, and a
 * permission the user took back from a site is refused it from then on.
 * @param isAllowed The app's own rule (which permissions any web page may have).
 * @param permissions The grants and what was taken back.
 * @returns The rule to use for requests (`record` true) and checks (`record` false).
 */
export function sitePermissionRule(
  isAllowed: (permission: string, url: string) => boolean,
  permissions: SitePermissionStore,
): (permission: string, url: string, record: boolean) => boolean {
  return (permission, url, record) => {
    if (!isAllowed(permission, url)) {
      return false;
    }
    let origin: string;
    try {
      origin = new URL(url).origin;
    } catch {
      return false;
    }
    if (permissions.isRevoked(origin, permission)) {
      return false;
    }
    // Only web pages are listed: the app's own pages always have what they need.
    if (record && /^https?:/i.test(url)) {
      permissions.recordGrant(origin, permission);
    }
    return true;
  };
}
