// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { ipcMain, type Session } from 'electron';
import { z } from 'zod';
import {
  IpcChannel,
  type CityMatch,
  type HistoryClearRange,
  type IpcResult,
  type PrivacyInfo,
} from '@shared/ipc-contract';
import type { AdBlocker } from '../adblock/AdBlocker';
import { isChromeSender } from '../ipc/senderGuards';
import { fetchJsonCapped, type Fetcher } from '../platform/WeatherMonitor';
import type { SettingsStore } from './SettingsStore';
import { findCity } from './privacyRules';
import type { SitePermissionStore } from './SitePermissionStore';

const rangeSchema = z.union([
  z.object({ unit: z.literal('all') }),
  z.object({ unit: z.enum(['hours', 'days', 'weeks', 'months']), amount: z.number().int().min(1).max(1000) }),
]);
const clearRequestSchema = z.object({
  history: z.boolean(),
  cookies: z.boolean(),
  cache: z.boolean(),
  searches: z.boolean(),
  range: rangeSchema,
});
const revokeRequestSchema = z.object({ origin: z.string().min(1).max(300), permission: z.string().min(1).max(64) });
const findCitySchema = z.string().trim().min(2).max(100);

/** What Privacy reaches outside the settings. */
export interface PrivacyDependencies {
  readonly store: SettingsStore;
  readonly adBlocker: AdBlocker;
  readonly permissions: SitePermissionStore;
  readonly session: Session;
  /** Clears the history in a range, and re-sends open History tabs their list. */
  readonly clearHistory: (range: HistoryClearRange) => void;
  /** Clears the address bar's recent searches in a range. */
  readonly clearSearches: (range: HistoryClearRange) => void;
  /** Fetches a URL as JSON; `fetchJsonCapped` unless a test supplies one. */
  readonly fetcher?: Fetcher;
}

/**
 * Wires Privacy's actions: the filter lists' state and Refresh Now, the city search for Weather, Clear browsing data,
 * the site permissions, and the page-side Global Privacy Control signal. Only the chrome may ask (except the GPC
 * question, whose answer is one switch). Call this exactly once for the app's lifetime.
 * @param deps What Privacy reaches.
 */
export function registerPrivacySettingsIpc(deps: PrivacyDependencies): void {
  const { store, adBlocker, permissions, session } = deps;
  const fetcher = deps.fetcher ?? fetchJsonCapped;

  const privacyInfo = async (): Promise<PrivacyInfo> => {
    const pin = await adBlocker.listsPin();
    return {
      listsCommit: pin.commit,
      listsPinned: pin.pinned,
      listsRefreshedAt: await adBlocker.listsRefreshedAt(),
      permissions: permissions.list(),
    };
  };

  ipcMain.handle(IpcChannel.SettingsPrivacyInfo, async (event) => (isChromeSender(event) ? privacyInfo() : null));

  ipcMain.handle(IpcChannel.SettingsAdBlockRefresh, async (event): Promise<IpcResult<PrivacyInfo>> => {
    if (!isChromeSender(event)) {
      return { ok: false, code: 'INVALID_REQUEST', message: 'Not allowed' };
    }
    return (await adBlocker.refreshNow())
      ? { ok: true, data: await privacyInfo() }
      : { ok: false, code: 'REFRESH_FAILED', message: 'The lists could not be fetched. The ones in use stay.' };
  });

  ipcMain.handle(IpcChannel.SettingsFindCity, async (event, raw: unknown): Promise<IpcResult<CityMatch[]>> => {
    const parsed = findCitySchema.safeParse(raw);
    if (!parsed.success || !isChromeSender(event)) {
      return { ok: false, code: 'INVALID_REQUEST', message: 'Type at least two letters' };
    }
    try {
      return { ok: true, data: await findCity(parsed.data, fetcher) };
    } catch {
      return { ok: false, code: 'LOOKUP_FAILED', message: 'The place search did not answer. Try again.' };
    }
  });

  ipcMain.handle(IpcChannel.SettingsClearData, async (event, raw: unknown): Promise<IpcResult<null>> => {
    const parsed = clearRequestSchema.safeParse(raw);
    if (!parsed.success || !isChromeSender(event)) {
      return { ok: false, code: 'INVALID_REQUEST', message: 'Nothing was cleared' };
    }
    const request = parsed.data;
    try {
      if (request.history) {
        deps.clearHistory(request.range);
      }
      if (request.searches) {
        deps.clearSearches(request.range);
      }
      if (request.cookies) {
        // Cookies and site data, all of it.
        await session.clearData({
          dataTypes: ['cookies', 'localStorage', 'indexedDB', 'serviceWorkers', 'fileSystems', 'webSQL'],
        });
      }
      if (request.cache) {
        await session.clearCache();
      }
      return { ok: true, data: null };
    } catch (error) {
      console.error('Clear browsing data failed', error);
      return { ok: false, code: 'CLEAR_FAILED', message: 'Not everything could be cleared' };
    }
  });

  ipcMain.handle(IpcChannel.SettingsRevokePermission, async (event, raw: unknown) => {
    const parsed = revokeRequestSchema.safeParse(raw);
    if (!parsed.success || !isChromeSender(event)) {
      return null;
    }
    permissions.revoke(parsed.data.origin, parsed.data.permission);
    return privacyInfo();
  });

  // A web tab's preload asks, before the page's scripts run, whether to show `navigator.globalPrivacyControl`.
  ipcMain.on(IpcChannel.TabGlobalPrivacyControl, (event) => {
    event.returnValue = store.get().privacy.globalPrivacyControl;
  });
}
