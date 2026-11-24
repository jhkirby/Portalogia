// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { useMemo, useState } from 'react';
import type { TracePageState } from '@shared/trace';
import { TraceGraph } from './TraceGraph';
import { TraceHostList } from './TraceHostList';
import { TraceTable } from './TraceTable';
import { ownerSlots } from './traceFormat';

interface TraceNetworkPanelProps {
  readonly state: TracePageState;
  /** The host picked in the list (the shown run's, or the page's own before any trace). */
  readonly selectedHost: string | null;
}

/**
 * The trace view's panel: the page's hosts down the left, each traced as it's picked, and the picked one's path on
 * the right as a network graph over a table of hops. The panel itself never scrolls: the host list and the hop table
 * each scroll in their own box. Every limit (one trace at a time, the cooldown) is enforced in main
 * (`SiteTraceService.select`), which says so in the run's message when it refuses. A running trace has no progress
 * line or Cancel: its hops fill in as they answer, and picking another host stops it.
 */
export function TraceNetworkPanel({ state, selectedHost }: TraceNetworkPanelProps) {
  const api = window.portalogiaTrace;
  const [highlightedHop, setHighlightedHop] = useState<number | null>(null);
  const run = state.run;
  const slots = useMemo(() => ownerSlots(run?.hops ?? []), [run]);

  if (!state.available) {
    return <p className="trace-message">Tracing isn&rsquo;t available on this system yet. It needs Windows&rsquo; tracert.</p>;
  }

  const running = run?.status === 'running';
  const hasHops = run !== null && run.hops.length > 0;
  // Only a trace that stopped short says anything: why it stopped.
  const status = !run || running || run.status === 'done' ? null : run.status === 'cancelled' ? 'Cancelled.' : (run.message ?? 'The trace stopped.');

  return (
    <div className="trace-network">
      {/* Four cells: the Hosts heading and the trace's status share the top row, so the host list and the graph below
          them start level. */}
      <h2 id="trace-hosts-heading" className="trace-heading trace-network__hosts-heading">
        Hosts ({state.hosts.length})
      </h2>
      <div className="trace-network__head">
        {status !== null && (
          <p className={`trace-status trace-status--${run?.status ?? 'done'}`} role="status" aria-live="polite">
            {status}
          </p>
        )}
      </div>

      <div className="trace-network__scroll trace-network__hosts" role="region" aria-labelledby="trace-hosts-heading">
        <TraceHostList hosts={state.hosts} selected={selectedHost} onSelect={(host) => api.select(host)} />
      </div>

      <section className="trace-network__main" aria-label={selectedHost ? `Path to ${selectedHost}` : 'Path'}>
        {state.busyElsewhere && !running && <p className="trace-muted">Another tab&rsquo;s trace is running. One trace runs at a time.</p>}
        {run && hasHops && (
          <>
            <TraceGraph run={run} slots={slots} highlightedHop={highlightedHop} onHighlight={setHighlightedHop} />
            <div className="trace-network__scroll trace-network__table">
              <TraceTable hops={run.hops} slots={slots} highlightedHop={highlightedHop} onHighlight={setHighlightedHop} />
            </div>
          </>
        )}
      </section>
    </div>
  );
}
