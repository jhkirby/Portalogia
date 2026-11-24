// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { test, expect } from '@playwright/test';
import { TRACE_COOLDOWN_MS, TRACE_HARD_TIMEOUT_MS, type TraceRun } from '../../src/shared/trace';
import { TraceRunner, type TraceProcessEvents } from '../../src/main/net/TraceRunner';

/** A stand-in for `tracert`: records what it was asked, and lets the test feed it output. */
class FakeTrace {
  public readonly calls: { ip: string; family: 4 | 6 }[] = [];
  public events: TraceProcessEvents | null = null;
  public kills = 0;

  public readonly spawn = (ip: string, family: 4 | 6, events: TraceProcessEvents) => {
    this.calls.push({ ip, family });
    this.events = events;
    return { kill: () => (this.kills += 1) };
  };
}

/** A clock and timers the test moves by hand. */
class FakeClock {
  public now = 1_000_000;
  private timers: { at: number; callback: () => void }[] = [];

  public readonly set = (callback: () => void, ms: number) => {
    const timer = { at: this.now + ms, callback };
    this.timers.push(timer);
    return timer;
  };

  public readonly clear = (handle: unknown) => {
    this.timers = this.timers.filter((timer) => timer !== handle);
  };

  public advance(ms: number): void {
    this.now += ms;
    const due = this.timers.filter((timer) => timer.at <= this.now);
    this.timers = this.timers.filter((timer) => timer.at > this.now);
    due.forEach((timer) => timer.callback());
  }
}

function setup(resolveTo: readonly string[] = ['93.184.215.14'], supported = true) {
  const fake = new FakeTrace();
  const clock = new FakeClock();
  const runner = new TraceRunner({
    spawnTrace: fake.spawn,
    resolveHost: async () => resolveTo,
    locate: (ip) => (ip === '93.184.215.14' ? { countryCode: 'US', countryName: 'United States', asn: 15133, org: 'Edgecast' } : null),
    supported,
    now: () => clock.now,
    setTimer: clock.set,
    clearTimer: clock.clear,
  });
  const runs: TraceRun[] = [];
  const request = { owner: 'tab-1', host: 'example.com', preferredIp: null, headers: {} };
  return { fake, clock, runner, runs, request, onUpdate: (run: TraceRun) => runs.push(run) };
}

test.describe('TraceRunner', () => {
  test('traces the checked IP literal, never the name, and locates each hop', async () => {
    const { fake, runner, runs, request, onUpdate } = setup();
    await runner.start(request, onUpdate);
    expect(fake.calls).toEqual([{ ip: '93.184.215.14', family: 4 }]);
    fake.events?.onOutput('  1    <1 ms    <1 ms    <1 ms  192.168.1.1\r\n  2    10 ms   ');
    fake.events?.onOutput(' 11 ms    12 ms  93.184.215.14\r\n');
    fake.events?.onExit(null);
    const last = runs[runs.length - 1]!;
    expect(last.status).toBe('done');
    expect(last.reachedTarget).toBe(true);
    expect(last.hops.map((hop) => [hop.hop, hop.ip, hop.addressClass])).toEqual([
      [1, '192.168.1.1', 'private'],
      [2, '93.184.215.14', 'public'],
    ]);
    // A private hop is never looked up.
    expect(last.hops[0]?.location).toBeNull();
    expect(last.hops[1]?.location?.countryCode).toBe('US');
    expect(runner.runningOwner).toBeNull();
  });

  test('prefers the address the page used, when it is still one of the checked ones', async () => {
    const { fake, runner, request, onUpdate } = setup(['93.184.215.14', '2606:2800::1']);
    await runner.start({ ...request, preferredIp: '2606:2800::1' }, onUpdate);
    expect(fake.calls).toEqual([{ ip: '2606:2800::1', family: 6 }]);
  });

  test('refuses a host with a private address, and spawns nothing', async () => {
    const { fake, runner, runs, request, onUpdate } = setup(['93.184.215.14', '10.0.0.8']);
    await runner.start(request, onUpdate);
    expect(fake.calls).toEqual([]);
    expect(runs[runs.length - 1]?.status).toBe('refused');
    expect(runs[runs.length - 1]?.message).toContain('10.0.0.8');
    expect(runner.runningOwner).toBeNull();
  });

  test('runs one trace at a time across the app', async () => {
    const { fake, runner, request, onUpdate } = setup();
    await runner.start(request, onUpdate);
    const second: TraceRun[] = [];
    await runner.start({ ...request, owner: 'tab-2', host: 'other.example' }, (run) => second.push(run));
    expect(second).toHaveLength(1);
    expect(second[0]?.status).toBe('refused');
    expect(fake.calls).toHaveLength(1);
  });

  test('a host traced moments ago waits out its cooldown, then may run again', async () => {
    const { fake, clock, runner, request, onUpdate } = setup();
    await runner.start(request, onUpdate);
    fake.events?.onExit(null);
    const again: TraceRun[] = [];
    await runner.start(request, (run) => again.push(run));
    expect(again[0]?.status).toBe('refused');
    expect(runner.activeCooldowns()['example.com']).toBe(1_000_000 + TRACE_COOLDOWN_MS);
    clock.advance(TRACE_COOLDOWN_MS);
    await runner.start(request, onUpdate);
    expect(fake.calls).toHaveLength(2);
  });

  test('cancel kills the process, only for its own tab', async () => {
    const { fake, runner, runs, request, onUpdate } = setup();
    await runner.start(request, onUpdate);
    runner.cancel('tab-other');
    expect(fake.kills).toBe(0);
    runner.cancel('tab-1');
    expect(fake.kills).toBe(1);
    expect(runs[runs.length - 1]?.status).toBe('cancelled');
    // Output after the cancel is ignored.
    fake.events?.onOutput('  1    1 ms    1 ms    1 ms  192.168.1.1\n');
    expect(runs[runs.length - 1]?.hops).toHaveLength(0);
  });

  test('a stuck trace is stopped by the hard timeout', async () => {
    const { fake, clock, runner, runs, request, onUpdate } = setup();
    await runner.start(request, onUpdate);
    clock.advance(TRACE_HARD_TIMEOUT_MS);
    expect(fake.kills).toBe(1);
    expect(runs[runs.length - 1]?.status).toBe('failed');
    expect(runner.runningOwner).toBeNull();
  });

  test('a tracer that fails to start reports it', async () => {
    const { fake, runner, runs, request, onUpdate } = setup();
    await runner.start(request, onUpdate);
    fake.events?.onExit(new Error('spawn tracert ENOENT'));
    expect(runs[runs.length - 1]?.status).toBe('failed');
    expect(runs[runs.length - 1]?.message).toContain('ENOENT');
  });

  test('an unsupported system refuses at once', async () => {
    const { fake, runner, runs, request, onUpdate } = setup(undefined, false);
    await runner.start(request, onUpdate);
    expect(runs[0]?.status).toBe('refused');
    expect(fake.calls).toEqual([]);
  });

  test('hops past the limit are dropped', async () => {
    const { fake, runner, runs, request, onUpdate } = setup();
    await runner.start(request, onUpdate);
    fake.events?.onOutput(' 31    1 ms    1 ms    1 ms  8.8.8.8\n');
    expect(runs[runs.length - 1]?.hops).toHaveLength(0);
  });
});
