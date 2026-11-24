// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import type { WebContents } from 'electron';
import { IpcChannel } from '@shared/ipc-contract';
import type { TraceHost, TracePageState, TraceRun } from '@shared/trace';
import { traceToCsv, traceToHtml, traceToJson } from '@shared/traceExport';
import { guessCdn } from '../net/cdnHints';
import { openableHostLink } from '../net/hostLink';
import type { GeoLookup } from '../net/GeoLookup';
import type { TraceRunner } from '../net/TraceRunner';
import type { SiteRequestLog } from './SiteRequestLog';

/** What a window's trace view lets the service do back to it. */
export interface TraceViewHooks {
  /** Takes the view off the page (the ✕, Escape). */
  readonly close: () => void;
  /** Opens a page in a new tab. */
  readonly openUrl: (url: string) => void;
  /** Copies text to the clipboard. */
  readonly copyText: (text: string) => void;
  /** Asks where to save a file, and saves it there. */
  readonly saveText: (defaultName: string, text: string) => Promise<void>;
  /** Asks where to save a PDF, and prints the given self-contained page into it. */
  readonly savePdf: (defaultName: string, html: string) => Promise<void>;
}

/** A tab's trace view, while it's on screen. */
interface Binding {
  readonly tabContents: WebContents;
  readonly page: WebContents;
  readonly hooks: TraceViewHooks;
}

/** What's kept per tab, in memory only, until the tab navigates or closes. */
interface TabTraces {
  readonly runs: Map<string, TraceRun>;
  selectedHost: string | null;
}

/**
 * Site tracing's main-side hub: binds each window's trace view (`TraceOverlay`) to the tab it's laid over, answers
 * the view's requests (`registerTraceIpc`), and pushes it the whole `TracePageState` whenever anything changes.
 *
 * Nothing is written to disk. Each tab's results stay in memory, per host, until the tab navigates or closes.
 */
export class SiteTraceService {
  private readonly bindings = new Map<string, Binding>();
  private readonly traces = new Map<string, TabTraces>();

  public constructor(
    private readonly log: SiteRequestLog,
    private readonly runner: TraceRunner,
    private readonly geo: GeoLookup,
  ) {}

  /**
   * A trace view went up over a tab's page.
   * @param tabId The tab.
   * @param tabContents The tab's page.
   * @param page The trace view's own page.
   * @param hooks What the view's window can do for it.
   */
  public bind(tabId: string, tabContents: WebContents, page: WebContents, hooks: TraceViewHooks): void {
    this.bindings.set(tabId, { tabContents, page, hooks });
    this.push(tabId);
    this.traceSelectedIfNew(tabId);
  }

  /**
   * A tab's trace view came down. Its running trace is stopped; its results stay for when it opens again.
   * @param tabId The tab.
   */
  public unbind(tabId: string): void {
    if (this.bindings.delete(tabId)) {
      this.runner.cancel(tabId);
    }
  }

  /**
   * A tab moved to another page: its traces belonged to the old one.
   * @param tabId The tab.
   */
  public tabNavigated(tabId: string): void {
    this.runner.cancel(tabId);
    this.traces.delete(tabId);
  }

  /**
   * A tab closed (its page was destroyed).
   * @param tabId The tab.
   * @param contentsId Its page's `webContents` id, whose request log goes too.
   */
  public tabClosed(tabId: string, contentsId: number): void {
    this.unbind(tabId);
    this.tabNavigated(tabId);
    this.log.forget(contentsId);
  }

  /**
   * Which tab a trace view's page belongs to, so a request from it can only act on that tab.
   * @param sender The page a request came from.
   * @returns The tab, or `null` if it isn't a bound trace view.
   */
  public tabIdForPage(sender: WebContents): string | null {
    for (const [tabId, binding] of this.bindings) {
      if (binding.page === sender) {
        return tabId;
      }
    }
    return null;
  }

  /**
   * Re-sends a bound view its state (its page just loaded).
   * @param tabId The tab.
   */
  public refresh(tabId: string): void {
    this.push(tabId);
  }

  /**
   * Traces one of the tab's page's hosts. A host the page didn't talk to is ignored: the view can't name arbitrary
   * ones.
   * @param tabId The tab.
   * @param host A host from the view's list.
   */
  private start(tabId: string, host: string): void {
    const binding = this.bindings.get(tabId);
    if (!binding) {
      return;
    }
    const logged = this.log.hostsFor(binding.tabContents.id).find((entry) => entry.host === host);
    if (!logged) {
      return;
    }
    const traces = this.tracesFor(tabId);
    traces.selectedHost = host;
    void this.runner.start(
      { owner: tabId, host, preferredIp: logged.addresses[0] ?? null, headers: logged.headers },
      (run) => {
        // A refusal while another trace runs belongs to this tab, but must not replace a finished result.
        const current = this.traces.get(tabId);
        if (current) {
          const previous = current.runs.get(host);
          if (run.status !== 'refused' || !previous || previous.status === 'running') {
            current.runs.set(host, run);
          } else {
            current.runs.set(host, { ...previous, message: run.message });
          }
        }
        this.pushAll();
      },
    );
  }

  /**
   * Picks a host in the view's list, which is how a trace starts: a host with no trace yet (or whose last one didn't
   * finish: cancelled, refused or failed) is traced at once, and picking the already-picked host again re-runs it.
   * Any other host's finished trace is just shown. This tab's own trace of another host is cancelled first, since
   * only one runs at a time; the runner still refuses one while another tab traces, or within a host's cooldown.
   * @param tabId The tab.
   * @param host A host from the view's list.
   */
  public select(tabId: string, host: string): void {
    const binding = this.bindings.get(tabId);
    if (!binding || !this.log.hostsFor(binding.tabContents.id).some((entry) => entry.host === host)) {
      return;
    }
    const traces = this.tracesFor(tabId);
    const reselected = traces.selectedHost === host;
    traces.selectedHost = host;
    const previous = traces.runs.get(host);
    const finished = previous !== undefined && (previous.status === 'done' || previous.status === 'running');
    if (previous?.status === 'running' || (finished && !reselected)) {
      this.push(tabId);
      return;
    }
    if (this.runner.runningOwner === tabId) {
      this.runner.cancel(tabId);
    }
    this.start(tabId, host);
  }

  /**
   * Copies a host's link (its origin, as the page reached it) to the clipboard. Built here from the log, so the view
   * can only name one of the page's own hosts, never a link of its choosing.
   * @param tabId The tab.
   * @param host A host from the view's list.
   */
  public copyHostLink(tabId: string, host: string): void {
    const link = this.hostLink(tabId, host);
    if (link !== null) {
      this.bindings.get(tabId)?.hooks.copyText(link);
    }
  }

  /**
   * Opens a host's site in a new tab: at https, and never a device on this computer or the local network, which
   * Open refuses (the view disables it for those).
   * @param tabId The tab.
   * @param host A host from the view's list.
   */
  public openHostLink(tabId: string, host: string): void {
    const binding = this.bindings.get(tabId);
    const entry = binding ? this.log.hostsFor(binding.tabContents.id).find((logged) => logged.host === host) : undefined;
    // Stricter than the copied link: never a local device, and always https (`openableHostLink`).
    const link = entry ? openableHostLink(entry.origin, entry.addresses) : null;
    if (link !== null) {
      binding?.hooks.openUrl(link);
    }
  }

  /**
   * Closes the tab's trace view.
   * @param tabId The tab.
   */
  public close(tabId: string): void {
    this.bindings.get(tabId)?.hooks.close();
  }

  /**
   * Copies the shown trace as CSV. Built here from main's own record, so the page can't put arbitrary text there.
   * @param tabId The tab.
   */
  public copyCsv(tabId: string): void {
    const run = this.shownRun(tabId);
    if (run) {
      this.bindings.get(tabId)?.hooks.copyText(traceToCsv(run));
    }
  }

  /**
   * Saves the shown trace as JSON, wherever the user picks.
   * @param tabId The tab.
   */
  public saveJson(tabId: string): void {
    const run = this.shownRun(tabId);
    const binding = this.bindings.get(tabId);
    if (run && binding) {
      const name = `trace-${run.host.replace(/[^a-z0-9.-]/gi, '_')}.json`;
      void binding.hooks.saveText(name, traceToJson(run, binding.tabContents.getURL(), this.geo.edition()));
    }
  }

  /**
   * Saves the shown trace as a PDF report, wherever the user picks. Built here from main's own record, like the CSV.
   * @param tabId The tab.
   */
  public savePdf(tabId: string): void {
    const run = this.shownRun(tabId);
    const binding = this.bindings.get(tabId);
    if (run && binding) {
      const name = `trace-${run.host.replace(/[^a-z0-9.-]/gi, '_')}.pdf`;
      void binding.hooks.savePdf(name, traceToHtml(run, binding.tabContents.getURL(), this.geo.edition()));
    }
  }

  /**
   * Everything a tab's view shows.
   * @param tabId The tab.
   */
  public stateFor(tabId: string): TracePageState | null {
    const binding = this.bindings.get(tabId);
    if (!binding || binding.tabContents.isDestroyed()) {
      return null;
    }
    const traces = this.tracesFor(tabId);
    const hosts: TraceHost[] = this.log.hostsFor(binding.tabContents.id).map((entry) => {
      const first = entry.addresses[0];
      const location = first !== undefined ? this.geo.lookup(first) : null;
      return {
        host: entry.host,
        addresses: entry.addresses,
        requestCount: entry.requestCount,
        isMainHost: entry.isMainHost,
        cdn: guessCdn(entry.headers, location?.asn ?? null, location?.org ?? null),
        canOpen: openableHostLink(entry.origin, entry.addresses) !== null,
      };
    });
    const runningOwner = this.runner.runningOwner;
    const selected = traces.selectedHost ?? hosts[0]?.host ?? null;
    return {
      pageUrl: binding.tabContents.getURL(),
      hosts,
      selectedHost: selected,
      available: this.runner.supported,
      run: selected !== null ? (traces.runs.get(selected) ?? null) : null,
      busyElsewhere: runningOwner !== null && runningOwner !== tabId,
      cooldowns: this.runner.activeCooldowns(),
      geoEdition: this.geo.edition(),
    };
  }

  private shownRun(tabId: string): TraceRun | null {
    const run = this.stateFor(tabId)?.run ?? null;
    return run && run.hops.length > 0 ? run : null;
  }

  private tracesFor(tabId: string): TabTraces {
    let traces = this.traces.get(tabId);
    if (!traces) {
      traces = { runs: new Map(), selectedHost: null };
      this.traces.set(tabId, traces);
    }
    return traces;
  }

  /**
   * Traces the view's picked host (the page's own, until another is picked) if it hasn't been yet, so the view opens
   * on a trace rather than an empty panel. Leaves another tab's running trace alone: that view's host is traced when
   * picked instead.
   * @param tabId The tab.
   */
  private traceSelectedIfNew(tabId: string): void {
    const binding = this.bindings.get(tabId);
    if (!binding || !this.runner.supported || this.runner.runningOwner !== null) {
      return;
    }
    const traces = this.tracesFor(tabId);
    const hosts = this.log.hostsFor(binding.tabContents.id);
    const host = traces.selectedHost ?? (hosts.find((entry) => entry.isMainHost) ?? hosts[0])?.host ?? null;
    if (host !== null && !traces.runs.has(host)) {
      this.start(tabId, host);
    }
  }

  /**
   * A host's link: its origin as the page reached it, with a trailing slash.
   * @param tabId The tab.
   * @param host A host from the view's list.
   * @returns The link, or `null` for a host the page didn't talk to.
   */
  private hostLink(tabId: string, host: string): string | null {
    const binding = this.bindings.get(tabId);
    const entry = binding ? this.log.hostsFor(binding.tabContents.id).find((logged) => logged.host === host) : undefined;
    return entry ? `${entry.origin}/` : null;
  }

  private push(tabId: string): void {
    const binding = this.bindings.get(tabId);
    const state = this.stateFor(tabId);
    if (binding && state && !binding.page.isDestroyed()) {
      binding.page.send(IpcChannel.TraceState, state);
    }
  }

  private pushAll(): void {
    for (const tabId of this.bindings.keys()) {
      this.push(tabId);
    }
  }
}
