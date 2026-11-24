// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { CDN_HEADER_NAMES } from '../net/cdnHints';

/** The parts of Electron's `webRequest` details the log reads (`onCompleted` and `onBeforeRedirect` both have them). */
export interface LoggedRequestDetails {
  readonly id: number;
  readonly url: string;
  readonly webContentsId?: number;
  readonly resourceType: string;
  readonly statusCode: number;
  readonly ip?: string;
  readonly fromCache: boolean;
  readonly responseHeaders?: Record<string, string[]>;
  /** Only on a redirect. */
  readonly redirectURL?: string;
}

/** One host, as the page's requests reached it. */
export interface LoggedHost {
  readonly host: string;
  readonly addresses: readonly string[];
  readonly requestCount: number;
  readonly isMainHost: boolean;
  /** Where the page reached it (`https://cdn.example:8443`): https if it was ever reached that way. */
  readonly origin: string;
  /** The CDN-revealing headers it answered with (`CDN_HEADER_NAMES`), names lower-cased. */
  readonly headers: Readonly<Record<string, string>>;
}

/** What's kept per page. */
interface PageLog {
  mainRequestId: number | null;
  mainHost: string | null;
  requestCount: number;
  hosts: Map<string, { addresses: Set<string>; count: number; origin: string; headers: Record<string, string> }>;
}

/** Past this, a page's further requests aren't logged (a page that streams forever shouldn't grow this forever). */
export const MAX_LOGGED_REQUESTS = 2000;

/**
 * Which hosts each page talked to, and at which addresses, for site tracing's host picker. Fed from the session's existing `webRequest` listeners (the session allows one
 * listener per event: `HistoryController` owns `onCompleted` and `onBeforeRedirect` and passes each event on), so
 * it never claims a listener of its own.
 *
 * A page's log starts over when a new document request begins: a main-frame request keeps its id across its
 * redirects, so a main-frame event with a new id is a new page. Memory only; nothing here is ever saved.
 */
export class SiteRequestLog {
  private readonly pages = new Map<number, PageLog>();

  /**
   * Takes a finished request (`onCompleted`).
   * @param details Electron's details.
   */
  public recordCompleted(details: LoggedRequestDetails): void {
    this.record(details, false);
  }

  /**
   * Takes a redirect (`onBeforeRedirect`).
   * @param details Electron's details, with `redirectURL`.
   */
  public recordRedirect(details: LoggedRequestDetails): void {
    this.record(details, true);
  }

  /**
   * The hosts a page talked to: its own first, then by how many requests went to each.
   * @param webContentsId The page.
   */
  public hostsFor(webContentsId: number): LoggedHost[] {
    const page = this.pages.get(webContentsId);
    if (!page) {
      return [];
    }
    return Array.from(page.hosts, ([host, entry]) => ({
      host,
      addresses: Array.from(entry.addresses),
      requestCount: entry.count,
      isMainHost: host === page.mainHost,
      origin: entry.origin,
      headers: { ...entry.headers },
    })).sort((a, b) => Number(b.isMainHost) - Number(a.isMainHost) || b.requestCount - a.requestCount || a.host.localeCompare(b.host));
  }

  /**
   * Drops a page's log (its tab closed).
   * @param webContentsId The page.
   */
  public forget(webContentsId: number): void {
    this.pages.delete(webContentsId);
  }

  /** Whether a page has a log at all. */
  public has(webContentsId: number): boolean {
    return this.pages.has(webContentsId);
  }

  private record(details: LoggedRequestDetails, isRedirect: boolean): void {
    const contentsId = details.webContentsId;
    if (contentsId === undefined) {
      return;
    }
    let host: string;
    let origin: string;
    try {
      const url = new URL(details.url);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return;
      }
      host = url.hostname;
      origin = url.origin;
    } catch {
      return;
    }

    let page = this.pages.get(contentsId);
    const isDocument = details.resourceType === 'mainFrame';
    if (isDocument && page?.mainRequestId !== details.id) {
      page = undefined;
    }
    if (!page) {
      page = {
        mainRequestId: isDocument ? details.id : null,
        mainHost: null,
        requestCount: 0,
        hosts: new Map(),
      };
      this.pages.set(contentsId, page);
    }

    // The document's own host is where it finally answered from, not a host it was redirected away from.
    if (isDocument && !isRedirect) {
      page.mainHost = host;
    }

    if (page.requestCount >= MAX_LOGGED_REQUESTS) {
      return;
    }
    page.requestCount += 1;
    let entry = page.hosts.get(host);
    if (!entry) {
      entry = { addresses: new Set(), count: 0, origin, headers: {} };
      page.hosts.set(host, entry);
    } else if (origin.startsWith('https:') && !entry.origin.startsWith('https:')) {
      entry.origin = origin;
    }
    entry.count += 1;
    if (details.ip) {
      entry.addresses.add(details.ip.replace(/^\[|\]$/g, ''));
    }
    for (const [name, values] of Object.entries(details.responseHeaders ?? {})) {
      const lower = name.toLowerCase();
      if (CDN_HEADER_NAMES.includes(lower) && entry.headers[lower] === undefined && values[0] !== undefined) {
        entry.headers[lower] = values[0].slice(0, 200);
      }
    }
  }
}
