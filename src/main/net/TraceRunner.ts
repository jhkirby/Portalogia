// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import {
  TRACE_COOLDOWN_MS,
  TRACE_HARD_TIMEOUT_MS,
  TRACE_MAX_HOPS,
  TRACE_PROBE_TIMEOUT_MS,
  type AddressClass,
  type IpLocation,
  type TraceHop,
  type TraceRun,
} from '@shared/trace';
import { system32Path } from '../platform/systemPaths';
import { guessCdn } from './cdnHints';
import { classifyAddress, resolvePublicAddresses, resolveWithDns, type HostResolver } from './publicAddress';
import { LineSplitter, parseTracertLine } from './tracertParser';

/** A running trace process, as the runner sees it. */
export interface TraceProcess {
  /** Stops it, and everything it started. */
  kill(): void;
}

/** What a trace process reports back. */
export interface TraceProcessEvents {
  /** Each chunk of its output. */
  readonly onOutput: (chunk: string) => void;
  /** It ended; `error` if it couldn't start or failed. */
  readonly onExit: (error: Error | null) => void;
}

/** Starts a trace to an IP literal. Injectable, so tests never run a real `tracert`. */
export type TraceSpawner = (ip: string, family: 4 | 6, events: TraceProcessEvents) => TraceProcess;

/** What the runner needs from outside. */
export interface TraceRunnerDeps {
  readonly spawnTrace: TraceSpawner;
  readonly resolveHost?: HostResolver;
  /** Locates a public address (`GeoLookup.lookup`). */
  readonly locate: (ip: string) => IpLocation | null;
  /** Whether this system can trace at all (Windows only for now). */
  readonly supported: boolean;
  readonly now?: () => number;
  readonly setTimer?: (callback: () => void, ms: number) => unknown;
  readonly clearTimer?: (handle: unknown) => void;
}

/** One request to trace a host. */
export interface TraceRequest {
  /** Who asked (a tab id): `cancel(owner)` stops only that one's trace. */
  readonly owner: string;
  readonly host: string;
  /** The address the page actually reached the host at, preferred if it's still among the checked ones. */
  readonly preferredIp: string | null;
  /** The host's kept response headers, for the CDN guess. */
  readonly headers: Readonly<Record<string, string>>;
}

/** Plain words for why an address isn't traced, for the page. */
const CLASS_WORDS: Readonly<Record<AddressClass, string>> = {
  public: 'public',
  private: 'on a private network',
  loopback: 'this computer',
  'link-local': 'a link-local address',
  cgnat: "on your provider's shared network",
  multicast: 'a multicast address',
  reserved: 'a reserved address',
};

/** The work in flight. */
interface ActiveTrace {
  readonly owner: string;
  run: TraceRun;
  process: TraceProcess | null;
  timeout: unknown;
  readonly onUpdate: (run: TraceRun) => void;
  readonly headers: Readonly<Record<string, string>>;
}

/**
 * Runs traceroutes, one at a time across the whole app, and enforces the limits in main rather than trusting the
 * page: 30 hops at most, a 1-second wait per probe, no automatic retries, a 30-second cooldown per host and a
 * 90-second hard stop. A host is resolved once and every address checked (`resolvePublicAddresses`); the trace is
 * then given the checked IP literal, never the name, so a DNS answer that changes in between can't point the probes
 * inside the network.
 */
export class TraceRunner {
  private active: ActiveTrace | null = null;
  private readonly cooldowns = new Map<string, number>();
  private readonly now: () => number;
  private readonly setTimer: (callback: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;

  public constructor(private readonly deps: TraceRunnerDeps) {
    this.now = deps.now ?? Date.now;
    this.setTimer = deps.setTimer ?? ((callback, ms) => setTimeout(callback, ms));
    this.clearTimer = deps.clearTimer ?? ((handle) => clearTimeout(handle as NodeJS.Timeout));
  }

  /** Whether tracing works on this system. */
  public get supported(): boolean {
    return this.deps.supported;
  }

  /** @returns The tab whose trace is running, or `null`. */
  public get runningOwner(): string | null {
    return this.active?.owner ?? null;
  }

  /**
   * When each host can be traced again; hosts already free are left out.
   * @returns Epoch ms by host.
   */
  public activeCooldowns(): Record<string, number> {
    const now = this.now();
    const out: Record<string, number> = {};
    for (const [host, until] of this.cooldowns) {
      if (until > now) {
        out[host] = until;
      } else {
        this.cooldowns.delete(host);
      }
    }
    return out;
  }

  /**
   * Starts a trace. Every outcome, refusals included, arrives through `onUpdate`: first a `running` or `refused`
   * run, then one per hop, then the finished one.
   * @param request What to trace, and for whom.
   * @param onUpdate Called with the whole run each time it changes.
   */
  public async start(request: TraceRequest, onUpdate: (run: TraceRun) => void): Promise<void> {
    const startedAt = this.now();
    const refuse = (message: string): void =>
      onUpdate(this.emptyRun(request.host, startedAt, 'refused', message));
    if (!this.deps.supported) {
      refuse("Tracing isn't available on this system yet.");
      return;
    }
    if (this.active) {
      refuse('A trace is already running. Wait for it to finish, or cancel it.');
      return;
    }
    const until = this.cooldowns.get(request.host) ?? 0;
    if (until > startedAt) {
      refuse(`${request.host} was just traced. Try again in ${Math.ceil((until - startedAt) / 1000)} s.`);
      return;
    }

    // Held from here, before the lookup, so two quick requests can't both get through.
    const active: ActiveTrace = {
      owner: request.owner,
      run: this.emptyRun(request.host, startedAt, 'running', null),
      process: null,
      timeout: null,
      onUpdate,
      headers: request.headers,
    };
    this.active = active;
    onUpdate(active.run);

    const resolution = await resolvePublicAddresses(request.host, this.deps.resolveHost ?? resolveWithDns);
    if (this.active !== active) {
      // Cancelled while resolving.
      return;
    }
    if (!resolution.ok) {
      this.active = null;
      onUpdate({
        ...active.run,
        status: 'refused',
        finishedAt: this.now(),
        message:
          resolution.reason === 'unresolved'
            ? `${request.host} couldn't be looked up, so it wasn't traced.`
            : `${resolution.address} is ${CLASS_WORDS[resolution.addressClass]}, so it wasn't traced.`,
      });
      return;
    }

    const targetIp =
      request.preferredIp !== null && resolution.addresses.includes(request.preferredIp)
        ? request.preferredIp
        : resolution.addresses[0]!;
    const family = isIP(targetIp) === 6 ? 6 : 4;
    const targetLocation = this.deps.locate(targetIp);
    active.run = {
      ...active.run,
      targetIp,
      family,
      targetLocation,
      cdn: guessCdn(request.headers, targetLocation?.asn ?? null, targetLocation?.org ?? null),
    };
    onUpdate(active.run);

    const splitter = new LineSplitter();
    const takeLines = (lines: readonly string[]): void => {
      for (const line of lines) {
        this.takeLine(active, line);
      }
    };
    active.timeout = this.setTimer(
      () => this.finish(active, 'failed', `Stopped after ${TRACE_HARD_TIMEOUT_MS / 1000} seconds.`),
      TRACE_HARD_TIMEOUT_MS,
    );
    // A cooldown starts as soon as probes are sent, however the trace then ends.
    this.cooldowns.set(request.host, startedAt + TRACE_COOLDOWN_MS);
    try {
      active.process = this.deps.spawnTrace(targetIp, family, {
        onOutput: (chunk) => {
          if (this.active === active) {
            takeLines(splitter.push(chunk));
          }
        },
        onExit: (error) => {
          if (this.active !== active) {
            return;
          }
          takeLines(splitter.flush());
          this.finish(active, error ? 'failed' : 'done', error ? `The trace couldn't run: ${error.message}` : null);
        },
      });
    } catch (error) {
      this.finish(active, 'failed', `The trace couldn't run: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Stops the running trace.
   * @param owner Only stop it if it's this tab's; omit to stop whichever is running.
   */
  public cancel(owner?: string): void {
    const active = this.active;
    if (active && (owner === undefined || active.owner === owner)) {
      this.finish(active, 'cancelled', null);
    }
  }

  /** Adds one output line's hop, located, to the run. */
  private takeLine(active: ActiveTrace, line: string): void {
    const parsed = parseTracertLine(line);
    if (!parsed || parsed.hop > TRACE_MAX_HOPS) {
      return;
    }
    const addressClass = parsed.ip !== null ? classifyAddress(parsed.ip) : null;
    const hop: TraceHop = {
      hop: parsed.hop,
      rtts: parsed.rtts,
      ip: parsed.ip,
      addressClass,
      location: parsed.ip !== null && addressClass === 'public' ? this.deps.locate(parsed.ip) : null,
    };
    const hops = [...active.run.hops.filter((existing) => existing.hop !== hop.hop), hop].sort((a, b) => a.hop - b.hop);
    active.run = {
      ...active.run,
      hops,
      reachedTarget: active.run.reachedTarget || (hop.ip !== null && hop.ip === active.run.targetIp),
    };
    active.onUpdate(active.run);
  }

  /** Ends the active trace: kills its process, clears its timer and reports the final run. */
  private finish(active: ActiveTrace, status: TraceRun['status'], message: string | null): void {
    if (this.active !== active) {
      return;
    }
    this.active = null;
    if (active.timeout !== null) {
      this.clearTimer(active.timeout);
    }
    if (status !== 'done') {
      active.process?.kill();
    }
    active.run = { ...active.run, status, message, finishedAt: this.now() };
    active.onUpdate(active.run);
  }

  /** A run with no hops yet. */
  private emptyRun(host: string, startedAt: number, status: TraceRun['status'], message: string | null): TraceRun {
    return {
      host,
      targetIp: null,
      family: null,
      status,
      hops: [],
      message,
      startedAt,
      finishedAt: status === 'running' ? null : startedAt,
      reachedTarget: false,
      targetLocation: null,
      cdn: null,
    };
  }
}

/**
 * Runs Windows' `tracert` on an IP literal: `-d` so it does no reverse lookups of its own, the hop and wait limits,
 * and the address family. Killing it takes the whole process tree, the way `MarkdownCodeRunner` stops a script. Both
 * `tracert` and `taskkill` are launched by full path (`system32Path`), never found by searching.
 */
export const spawnTracert: TraceSpawner = (ip, family, events) => {
  const child = spawn(
    system32Path(['tracert.exe']),
    ['-d', '-h', String(TRACE_MAX_HOPS), '-w', String(TRACE_PROBE_TIMEOUT_MS), family === 6 ? '-6' : '-4', ip],
    { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let ended = false;
  const end = (error: Error | null): void => {
    if (!ended) {
      ended = true;
      events.onExit(error);
    }
  };
  // Digits, dots and colons are all ASCII in every console code page, which is all that's read.
  child.stdout.setEncoding('latin1');
  child.stdout.on('data', (chunk: string) => events.onOutput(chunk));
  child.on('error', (error) => end(error));
  child.on('close', () => end(null));
  return {
    kill: () => {
      if (child.pid !== undefined && child.exitCode === null) {
        spawn(system32Path(['taskkill.exe']), ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on(
          'error',
          () => undefined,
        );
      }
    },
  };
};

/**
 * Replays recorded `tracert` output instead of probing, a line every 50 ms: what end-to-end tests use, so they never
 * depend on real routes. Only ever chosen in an unpackaged build (`SiteTraceService`).
 * @param file The recorded output.
 */
export function replayTraceFile(file: string): TraceSpawner {
  return (_ip, _family, events) => {
    let stopped = false;
    void readFile(file, 'latin1').then(
      async (text) => {
        for (const line of text.split(/\r?\n/)) {
          if (stopped) {
            return;
          }
          events.onOutput(`${line}\n`);
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        if (!stopped) {
          events.onExit(null);
        }
      },
      (error: unknown) => events.onExit(error instanceof Error ? error : new Error(String(error))),
    );
    return {
      kill: () => {
        stopped = true;
      },
    };
  };
}
