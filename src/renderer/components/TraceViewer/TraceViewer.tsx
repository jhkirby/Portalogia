// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { useEffect, useState } from 'react';
import type { TracePageState } from '@shared/trace';
import { TraceNetworkPanel } from './TraceNetworkPanel';

/**
 * The trace view's whole page (`trace.html`), laid over a browser tab's page by `TraceOverlay`. A header with the
 * page's address and the ✕ that goes back to the page (Escape too), over the network panel. All of it comes from
 * main as one `TracePageState`.
 */
export function TraceViewer() {
  const api = window.portalogiaTrace;
  const [state, setState] = useState<TracePageState | null>(null);

  useEffect(() => api.onState(setState), [api]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        api.close();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [api]);

  if (!state) {
    return <div className="trace" />;
  }
  const selectedHost = state.selectedHost;

  return (
    <div className="trace">
      <header className="trace__header">
        <div className="trace__title">
          <h1>Site Trace</h1>
          <span className="trace__url chrome-tooltip" data-tooltip={state.pageUrl}>
            {state.pageUrl}
          </span>
        </div>
        <button
          type="button"
          className="trace__close chrome-tooltip"
          aria-label="Close trace"
          data-tooltip="Close (Esc)"
          onClick={() => api.close()}
        >
          <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>

      <main className="trace__body">
        <TraceNetworkPanel state={state} selectedHost={selectedHost} />
      </main>
    </div>
  );
}
