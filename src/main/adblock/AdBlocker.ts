// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { ipcMain, type IpcMainInvokeEvent, type Session } from 'electron';
import { ElectronBlocker, Request } from '@ghostery/adblocker-electron';
import type { AdBlockState } from '@shared/ipc-contract';
import type { Settings } from '@shared/settings';
import { isThirdParty } from '../net/thirdParty';
import type { AdBlockStore } from './AdBlockStore';
import { buildRefreshedEngine, usePinnedResources } from './filterLists';
import { stripTrackingParams } from './trackingParams';

/** A refreshed engine older than this isn't used; the shipped one is, while the lists are fetched again. */
const ENGINE_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

/** Where the engine comes from and goes (SEC-012, `filterLists.ts`). */
export interface AdBlockEnginePaths {
  /**
   * The folder holding the engine the app ships and the pinned script library (`engine.bin`, `resources.json`):
   * inside app.asar when packaged, so covered by its integrity check.
   */
  readonly shippedDir: string;
  /** Where the engine built from refreshed lists is cached between runs, in a folder of its own. */
  readonly cache: string;
  /** Where versions before SEC-012 cached a downloaded engine, scripts included: removed. */
  readonly legacyCache?: string;
}

/** More than this many popups from one page within the window count as spam. */
const POPUP_BURST_WINDOW_MS = 2000;
const POPUP_BURST_LIMIT = 2;

/** How often a burst of blocked requests is folded into one state push to the chrome. */
const NOTIFY_THROTTLE_MS = 250;

/** Takes over a response's headers (returning the replacement), or declines with `null`. */
/** The Privacy settings the blocker follows, read at each request so a change applies at once. */
export type PrivacyOptions = Pick<
  Settings['privacy'],
  'doNotTrack' | 'globalPrivacyControl' | 'stripTracking' | 'adBlockListRefresh' | 'blockThirdPartyCookies'
>;

/** Removes the named headers (any case) from a header map; `null` if none was there. */
function withoutHeaders<T extends Record<string, unknown>>(headers: T | undefined, names: readonly string[]): T | null {
  if (!headers) {
    return null;
  }
  const remove = Object.keys(headers).filter((key) => names.includes(key.toLowerCase()));
  if (remove.length === 0) {
    return null;
  }
  const copy = { ...headers };
  for (const key of remove) {
    delete copy[key];
  }
  return copy;
}

/** Says whether a request must be stopped before it's sent, whatever the blocker would say (`addRequestGuard`). */
export type RequestGuard = (details: Electron.OnBeforeRequestListenerDetails) => boolean;

export type HeadersInterceptor = (
  details: Electron.OnHeadersReceivedListenerDetails,
) => Electron.HeadersReceivedResponse | null;

/**
 * Sites (and their subdomains) whose pages get no scriptlets, only the network and cosmetic filters. The lists'
 * scriptlets for YouTube rewrite its player's own requests and responses, and are written for an injector that runs
 * them before any of the page's scripts (uBlock Origin's); this engine can only run them once the page is under way,
 * and YouTube's player, already holding the originals, then restarted its video over and over and never played it —
 * a reload sometimes got past it. Without them the video plays at once (its own ads may play first).
 */
const SCRIPTLET_FREE_SITES = ['youtube.com', 'youtube-nocookie.com'];

/** @returns Whether a frame at this address gets no scriptlets (`SCRIPTLET_FREE_SITES`). */
function isScriptletFree(url: string): boolean {
  const host = hostOf(url);
  return SCRIPTLET_FREE_SITES.some((site) => host === site || host.endsWith(`.${site}`));
}

/**
 * A scriptlet's source, in a function of its own. The engine hands each scriptlet over as bare source, and the
 * scriptlets are written for injectors that wrap each one this way: several declare the same top-level helper
 * (`class JSONPath`), so run as separate top-level scripts in one page, the second and every later one failed on
 * "already declared", half-applied. `this` stays the page's `window`, as at top level.
 * @param code The scriptlet's source.
 * @returns The same source, scoped to itself.
 */
function scopeScriptlet(code: string): string {
  return `(function () {\n${code}\n}).call(this);`;
}

/**
 * The event the engine's cosmetic handler is given, with a stand-in `sender` that injects into the frame that asked:
 * the engine injects through `event.sender`, the whole page's `webContents`, which always lands in the page's top
 * frame — so a frame below it (YouTube has several) had its filters run in the top frame instead. Every scriptlet is
 * scoped to itself on the way (`scopeScriptlet`), and none is run on a site that breaks under them
 * (`SCRIPTLET_FREE_SITES`). The top frame's styles go in as the page's own user stylesheet, as before; a frame below
 * it, which has no `insertCSS`, gets them as a `<style>` element.
 * @param event The request, as the page's preload sent it.
 * @returns The event to hand the engine, or `null` when the frame that asked is already gone.
 */
function frameScopedEvent(event: IpcMainInvokeEvent): IpcMainInvokeEvent | null {
  const frame = event.senderFrame;
  if (!frame || frame.isDestroyed()) {
    return null;
  }
  const isTopFrame = frame === event.sender.mainFrame;
  const sender = {
    executeJavaScript: (code: string, userGesture?: boolean): Promise<unknown> =>
      isScriptletFree(frame.url) ? Promise.resolve() : frame.executeJavaScript(scopeScriptlet(code), userGesture),
    insertCSS: (css: string, options?: Electron.InsertCSSOptions): Promise<unknown> =>
      isTopFrame
        ? event.sender.insertCSS(css, options)
        : frame.executeJavaScript(
            `(() => { const style = document.createElement('style'); style.textContent = ${JSON.stringify(css)}; ` +
              `(document.head || document.documentElement).appendChild(style); })()`,
          ),
  };
  // The engine reads `frameId` and `processId` too: they come through from the real event underneath.
  return Object.create(event, { sender: { value: sender } }) as IpcMainInvokeEvent;
}

/** @returns The hostname of a URL, or `''` if it has none. */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

/**
 * Blocks ads, trackers, and annoyances for every tab, in five ways:
 *  1. network filters (EasyList, EasyPrivacy, uBlock's lists, cookie-notice
 *     lists) cancel the request before it leaves;
 *  2. cosmetic filters hide what's left of an ad's slot, and scriptlets stop
 *     scripted ads (e.g. a video site's pre-roll);
 *  3. popups to ad hosts, and bursts of popups, are dropped;
 *  4. tracking query parameters (`utm_*`, `fbclid`, ...) are stripped from
 *     page navigations;
 *  5. requests say "Do Not Track" and "Global Privacy Control", and third-party
 *     cookies are held back, each as Privacy in Settings says.
 * Blocking is switchable globally and per site (`AdBlockStore`).
 *
 * Electron allows one listener per `webRequest` event, so this class owns
 * `onHeadersReceived` for the whole session and lets other code (the chrome's
 * CSP) hook in through `addHeadersInterceptor` rather than competing for it.
 */
export class AdBlocker {
  private blocker: ElectronBlocker | null = null;
  private session: Session | null = null;
  private readonly interceptors: HeadersInterceptor[] = [];
  private readonly requestGuards: RequestGuard[] = [];
  private readonly blockedByContents = new Map<number, number>();
  private readonly popupTimes = new Map<number, number[]>();
  private notifyTimer: ReturnType<typeof setTimeout> | null = null;
  private pinnedResources: string | null = null;
  private refreshing: Promise<boolean> | null = null;

  /**
   * @param store The user's settings.
   * @param paths Where the engine comes from and is cached.
   * @param tabIdOf Maps a `webContents` id to the tab showing it, so counts can be reported per tab.
   * @param onChange Called (throttled) when the state the chrome shows has changed.
   * @param privacy The Privacy settings (Do Not Track, GPC, tracking parameters, list refresh, third-party cookies).
   */
  public constructor(
    private readonly store: AdBlockStore,
    private readonly paths: AdBlockEnginePaths,
    private readonly tabIdOf: (webContentsId: number) => string | undefined,
    private readonly onChange: () => void,
    private readonly privacy: () => PrivacyOptions,
  ) {}

  /**
   * Hooks into a session straight away - so Do Not Track and the CSP chain
   * work from the first request - then loads the filter lists in the
   * background and starts blocking as soon as they're ready.
   */
  public async start(session: Session): Promise<void> {
    this.session = session;
    this.installSessionHooks();
    try {
      await this.loadEngine();
    } catch (error) {
      console.error('Ad blocker could not load its filter lists; continuing without network blocking', error);
    }
  }

  /**
   * Adds a check that sees every request before the blocker does, and stops it if it says so — this class owns the
   * session's one `onBeforeRequest`, so others ask through here (a page opened from the computer's network switch).
   * @returns A function that removes it again.
   */
  public addRequestGuard(guard: RequestGuard): () => void {
    this.requestGuards.push(guard);
    return () => {
      const index = this.requestGuards.indexOf(guard);
      if (index >= 0) {
        this.requestGuards.splice(index, 1);
      }
    };
  }

  /**
   * Adds a handler that sees every response's headers before the blocker does.
   * @returns A function that removes it again.
   */
  public addHeadersInterceptor(interceptor: HeadersInterceptor): () => void {
    this.interceptors.push(interceptor);
    return () => {
      const index = this.interceptors.indexOf(interceptor);
      if (index >= 0) {
        this.interceptors.splice(index, 1);
      }
    };
  }

  /** @returns Everything the chrome shows about the blocker. */
  public getState(): AdBlockState {
    const blockedByTab: Record<string, number> = {};
    for (const [contentsId, count] of this.blockedByContents) {
      const tabId = this.tabIdOf(contentsId);
      if (tabId) {
        blockedByTab[tabId] = count;
      }
    }
    return { enabled: this.store.enabled, allowedSites: this.store.allowedSites, blockedByTab };
  }

  public setEnabled(enabled: boolean): void {
    this.store.setEnabled(enabled);
    this.notify(true);
  }

  public setSiteAllowed(host: string, allowed: boolean): void {
    this.store.setSiteAllowed(host, allowed);
    this.notify(true);
  }

  /**
   * Whether a page should be stopped from opening a popup.
   * @param url The popup's address.
   * @param opener The page that asked for it.
   * @param openerContentsId That page's `webContents` id, for counting bursts.
   */
  public shouldBlockPopup(url: string, opener: string, openerContentsId: number): boolean {
    if (!this.isActiveFor(opener)) {
      return false;
    }
    const now = Date.now();
    const recent = (this.popupTimes.get(openerContentsId) ?? []).filter((t) => now - t < POPUP_BURST_WINDOW_MS);
    recent.push(now);
    this.popupTimes.set(openerContentsId, recent);

    const isAdHost = this.blocker?.match(Request.fromRawDetails({ url, sourceUrl: opener, type: 'other' })).match === true;
    if (isAdHost || recent.length > POPUP_BURST_LIMIT) {
      this.count(openerContentsId);
      return true;
    }
    return false;
  }

  /**
   * Privacy → Refresh Now: fetches the lists again and switches to the engine built from them.
   * @returns Whether it worked; on failure the engine in use stays.
   */
  public refreshNow(): Promise<boolean> {
    this.refreshing ??= this.refresh(this.pinnedResources).finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  /** @returns When the lists were last refreshed on this computer (ms), or `null` if never. */
  public async listsRefreshedAt(): Promise<number | null> {
    try {
      return (await stat(this.paths.cache)).mtimeMs;
    } catch {
      return null;
    }
  }

  /** @returns The pin of the lists the app ships (`adblock-lock.json`), or `null`s if it can't be read. */
  public async listsPin(): Promise<{ commit: string | null; pinned: string | null }> {
    try {
      const lock: unknown = JSON.parse(await readFile(join(this.paths.shippedDir, 'adblock-lock.json'), 'utf-8'));
      const field = (key: string): string | null => {
        const value = typeof lock === 'object' && lock !== null ? (lock as Record<string, unknown>)[key] : null;
        return typeof value === 'string' ? value : null;
      };
      return { commit: field('commit'), pinned: field('pinned') };
    } catch {
      return { commit: null, pinned: null };
    }
  }

  /** Forgets a closed page's counters. */
  public forget(webContentsId: number): void {
    this.blockedByContents.delete(webContentsId);
    this.popupTimes.delete(webContentsId);
  }

  /** @returns Whether blocking applies to a page at this address. */
  private isActiveFor(pageUrl: string): boolean {
    if (!this.store.enabled) {
      return false;
    }
    const host = hostOf(pageUrl);
    return host === '' || !this.store.isSiteAllowed(host);
  }

  /**
   * Starts blocking with the best engine on hand, and refreshes the lists in the background when it's due. A fresh
   * refreshed engine is used if there is one, its script library replaced with the pinned one; otherwise the shipped
   * engine is, and the lists are fetched again.
   */
  private async loadEngine(): Promise<void> {
    if (this.paths.legacyCache) {
      await rm(this.paths.legacyCache, { force: true });
    }
    const pinnedResources = await readFile(join(this.paths.shippedDir, 'resources.json'), 'utf-8').catch(() => null);
    this.pinnedResources = pinnedResources;
    if (pinnedResources === null) {
      console.warn('Ad blocker: no pinned script library (run npm run adblock:fetch); filtering without scripts');
    }
    const cached = await this.readCachedEngine(pinnedResources);
    const engine = cached ?? (await this.readShippedEngine());
    if (engine) {
      this.use(engine);
    }
    // Privacy → "Refresh the lists while the app runs" off: the shipped engine (or the last refreshed one) is kept.
    if (!cached && this.privacy().adBlockListRefresh) {
      void this.refreshNow();
    }
  }

  /**
   * The engine built from the last refresh, if it's recent enough, with the pinned script library put back in.
   * @param pinnedResources The pinned library, or `null`.
   * @returns The engine, or `null` if there's none, it's old, or it doesn't read.
   */
  private async readCachedEngine(pinnedResources: string | null): Promise<ElectronBlocker | null> {
    try {
      const { mtimeMs } = await stat(this.paths.cache);
      if (Date.now() - mtimeMs > ENGINE_MAX_AGE_MS) {
        return null;
      }
      const engine = ElectronBlocker.deserialize(await readFile(this.paths.cache));
      usePinnedResources(engine, pinnedResources);
      return engine;
    } catch {
      return null;
    }
  }

  /** @returns The engine the app ships, or `null` if it's missing or from another version of the engine. */
  private async readShippedEngine(): Promise<ElectronBlocker | null> {
    try {
      return ElectronBlocker.deserialize(await readFile(join(this.paths.shippedDir, 'engine.bin')));
    } catch (error) {
      console.warn('Ad blocker: the shipped engine could not be read; waiting for the lists', error);
      return null;
    }
  }

  /**
   * Fetches the lists again, builds an engine from them and the pinned script library, caches it in a folder only
   * this account can use, and switches to it. On any failure the engine in use stays.
   * @param pinnedResources The pinned library, or `null`.
   */
  private async refresh(pinnedResources: string | null): Promise<boolean> {
    try {
      const engine = await buildRefreshedEngine((url, init) => fetch(url, init), pinnedResources);
      await mkdir(dirname(this.paths.cache), { recursive: true, mode: 0o700 });
      await writeFile(this.paths.cache, engine.serialize(), { mode: 0o600 });
      this.use(engine);
      return true;
    } catch (error) {
      console.warn('Ad blocker: refreshing the lists failed; keeping the engine in use', error);
      return false;
    }
  }

  /** Switches to an engine; the first one also turns on cosmetic filtering. */
  private use(engine: ElectronBlocker): void {
    this.wrap(engine);
    const first = this.blocker === null;
    this.blocker = engine;
    if (first && this.session) {
      this.enableCosmeticFiltering(this.session);
    }
  }

  /**
   * Registers the page-side script that hides ad slots and runs scriptlets, and
   * the IPC it asks main through. The blocker's own `enableBlockingInSession`
   * isn't used: it would claim `onHeadersReceived`, which this class owns.
   */
  private enableCosmeticFiltering(session: Session): void {
    const preloadPath = createRequire(import.meta.url).resolve('@ghostery/adblocker-electron-preload');
    if (!session.getPreloadScripts().some((script) => script.filePath === preloadPath)) {
      session.registerPreloadScript({ type: 'frame', filePath: preloadPath });
    }
    // Look the engine and its handlers up per call: a refresh swaps the engine, and `wrap` replaced the handlers with
    // ones that honor the switch and allowlist.
    ipcMain.handle('@ghostery/adblocker/inject-cosmetic-filters', (event, url: string, msg) =>
      this.blocker?.onInjectCosmeticFilters(event, url, msg),
    );
    ipcMain.handle('@ghostery/adblocker/is-mutation-observer-enabled', (event) =>
      this.blocker?.onIsMutationObserverEnabled(event) ?? false,
    );
  }

  /** Puts the on/off switch, the allowlist, and the counter in front of the engine's own handlers. */
  private wrap(blocker: ElectronBlocker): void {
    const onBeforeRequest = blocker.onBeforeRequest;
    blocker.onBeforeRequest = (details, callback) => {
      if (details.resourceType === 'mainFrame') {
        // A new page: its counter starts over, and tracking parameters come off its address.
        this.blockedByContents.delete(details.webContentsId ?? -1);
        this.notify();
        const cleaned =
          this.privacy().stripTracking && this.isActiveFor(details.url) ? stripTrackingParams(details.url) : null;
        callback(cleaned ? { redirectURL: cleaned } : {});
        return;
      }
      if (!this.isActiveFor(details.webContents?.getURL() ?? details.referrer)) {
        callback({});
        return;
      }
      onBeforeRequest(details, (response) => {
        if (response.cancel === true || response.redirectURL !== undefined) {
          this.count(details.webContentsId);
        }
        callback(response);
      });
    };

    const onInject = blocker.onInjectCosmeticFilters;
    blocker.onInjectCosmeticFilters = async (event, url, msg) => {
      // The preload runs in the chrome and its overlays too; only web pages are filtered.
      if (!/^https?:/i.test(url) || !this.isActiveFor(event.sender.getURL() || url)) {
        return;
      }
      // Each frame's filters go into that frame, not its page's top frame (see `frameScopedEvent`).
      const scoped = frameScopedEvent(event);
      if (scoped) {
        await onInject(scoped, url, msg);
      }
    };

    const onHeaders = blocker.onHeadersReceived;
    blocker.onHeadersReceived = (details, callback) => {
      if (!this.isActiveFor(details.webContents?.getURL() ?? details.referrer)) {
        callback({});
        return;
      }
      onHeaders(details, callback);
    };
  }

  /** Claims the `webRequest` events this class owns outright. */
  private installSessionHooks(): void {
    const session = this.session;
    if (!session) {
      return;
    }
    session.webRequest.onHeadersReceived((details, callback) => {
      // Privacy → Block third-party cookies: a response from another site than the tab's page sets none, whatever the
      // interceptors or the blocker answer.
      const stripCookies =
        this.privacy().blockThirdPartyCookies && isThirdParty(details.url, details.webContents?.getURL());
      const done = (response: Electron.HeadersReceivedResponse): void => {
        if (!stripCookies || response.cancel === true) {
          callback(response);
          return;
        }
        const stripped = withoutHeaders(response.responseHeaders ?? details.responseHeaders, ['set-cookie']);
        callback(stripped ? { ...response, responseHeaders: stripped } : response);
      };
      for (const interceptor of this.interceptors) {
        const response = interceptor(details);
        if (response) {
          done(response);
          return;
        }
      }
      if (this.blocker) {
        this.blocker.onHeadersReceived(details, done);
      } else {
        done({});
      }
    });
    // Claimed whether or not the lists have loaded: the guards apply from the first request.
    session.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, callback) => {
      if (this.requestGuards.some((guard) => guard(details))) {
        callback({ cancel: true });
        return;
      }
      if (this.blocker) {
        this.blocker.onBeforeRequest(details, callback);
      } else {
        callback({});
      }
    });
    session.webRequest.onBeforeSendHeaders((details, callback) => {
      if (!/^https?:/i.test(details.url)) {
        callback({ requestHeaders: details.requestHeaders });
        return;
      }
      // Privacy → Tracking and Cookies, each its own switch (no longer tied to the ad blocker being on).
      const privacy = this.privacy();
      const thirdParty = privacy.blockThirdPartyCookies && isThirdParty(details.url, details.webContents?.getURL());
      const headers: Record<string, string> = {
        ...(thirdParty ? (withoutHeaders(details.requestHeaders, ['cookie']) ?? details.requestHeaders) : details.requestHeaders),
      };
      if (privacy.doNotTrack) {
        headers['DNT'] = '1';
      }
      if (privacy.globalPrivacyControl) {
        headers['Sec-GPC'] = '1';
      }
      callback({ requestHeaders: headers });
    });
  }

  private count(webContentsId: number | undefined): void {
    if (webContentsId === undefined) {
      return;
    }
    this.blockedByContents.set(webContentsId, (this.blockedByContents.get(webContentsId) ?? 0) + 1);
    this.notify();
  }

  private notify(immediately = false): void {
    if (immediately) {
      if (this.notifyTimer) {
        clearTimeout(this.notifyTimer);
        this.notifyTimer = null;
      }
      this.onChange();
      return;
    }
    if (!this.notifyTimer) {
      this.notifyTimer = setTimeout(() => {
        this.notifyTimer = null;
        this.onChange();
      }, NOTIFY_THROTTLE_MS);
    }
  }
}
