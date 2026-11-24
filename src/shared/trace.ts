// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

/**
 * The data site tracing shows, shared by main (`SiteTraceService`, `TraceRunner`) and the trace page
 * (`TraceViewer`). Everything here lives in memory only: no trace is ever written to disk.
 */

/** What kind of address an IP is (`publicAddress.classifyAddress`). Only `public` ones are traced or located. */
export type AddressClass = 'public' | 'private' | 'loopback' | 'link-local' | 'cgnat' | 'multicast' | 'reserved';

/** Plain words for each address class, for the table, the graph's labels and the PDF report. */
export const ADDRESS_CLASS_LABELS: Readonly<Record<AddressClass, string>> = {
  public: 'Public',
  private: 'Private network',
  loopback: 'This computer',
  'link-local': 'Link-local',
  cgnat: "Provider's shared network",
  multicast: 'Multicast',
  reserved: 'Reserved',
};

/** Where an address is estimated to be, and who runs it, from the bundled offline databases. */
export interface IpLocation {
  /** ISO 3166-1 alpha-2, e.g. `US`. */
  readonly countryCode: string | null;
  readonly countryName: string | null;
  /** The autonomous system (network) the address belongs to. */
  readonly asn: number | null;
  readonly org: string | null;
}

/** A content delivery network a host seems to be served by, and what gave it away. */
export interface CdnHint {
  readonly name: string;
  readonly evidence: string;
}

/** One host the page loaded something from. */
export interface TraceHost {
  readonly host: string;
  /** Every address the page's requests to it reached, as Electron reported them. */
  readonly addresses: readonly string[];
  readonly requestCount: number;
  /** The host of the page's own document. */
  readonly isMainHost: boolean;
  readonly cdn: CdnHint | null;
  /** Whether Open may open it: not a device on this computer or the local network (`openableHostLink`). */
  readonly canOpen: boolean;
}

/** One hop of a traceroute. */
export interface TraceHop {
  readonly hop: number;
  /** Each probe's round-trip time in milliseconds, `null` for a probe that timed out. */
  readonly rtts: readonly (number | null)[];
  /** The router that replied, or `null` if none did. */
  readonly ip: string | null;
  readonly addressClass: AddressClass | null;
  /** Only for a public `ip`. */
  readonly location: IpLocation | null;
}

/** Where a trace is. */
export type TraceStatus = 'running' | 'done' | 'cancelled' | 'failed' | 'refused';

/** One trace to one host: its hops so far, and how it ended. */
export interface TraceRun {
  readonly host: string;
  /** The checked address `tracert` was given (never the name: see `TraceRunner`). */
  readonly targetIp: string | null;
  readonly family: 4 | 6 | null;
  readonly status: TraceStatus;
  readonly hops: readonly TraceHop[];
  /** Why it was refused or failed, for the page to show. */
  readonly message: string | null;
  readonly startedAt: number;
  readonly finishedAt: number | null;
  /** Whether the last hop is the target itself. */
  readonly reachedTarget: boolean;
  readonly targetLocation: IpLocation | null;
  readonly cdn: CdnHint | null;
}

/** Everything the trace page shows, pushed whole on each change. */
export interface TracePageState {
  readonly pageUrl: string;
  readonly hosts: readonly TraceHost[];
  /** The host picked in the list: the last one traced or chosen, else the page's own. */
  readonly selectedHost: string | null;
  /** `false` where tracing isn't available (only Windows' `tracert` is supported). */
  readonly available: boolean;
  /** The trace being shown: the running one, or the last one for the chosen host. */
  readonly run: TraceRun | null;
  /** Whether another tab's trace is running (only one runs at a time). */
  readonly busyElsewhere: boolean;
  /** When each host can be traced again, by host (epoch ms). */
  readonly cooldowns: Readonly<Record<string, number>>;
  /** The location databases' edition, e.g. `November 2026`. */
  readonly geoEdition: string | null;
}

/** The most hops a trace goes out to (`tracert -h`). */
export const TRACE_MAX_HOPS = 30;
/** How long `tracert` waits for each probe's reply. */
export const TRACE_PROBE_TIMEOUT_MS = 1000;
/** How long before the same host can be traced again. */
export const TRACE_COOLDOWN_MS = 30_000;
/** A trace that hasn't finished by now is stopped. */
export const TRACE_HARD_TIMEOUT_MS = 90_000;
