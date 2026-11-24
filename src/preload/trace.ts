// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { contextBridge, ipcRenderer } from 'electron';
import type { PortalogiaTraceApi } from '@shared/ipc-contract';
import type { TracePageState } from '@shared/trace';

// Channel names inlined as literals — see `terminal.ts` for why a sandboxed preload can't share the `IpcChannel`
// runtime object. `TraceOverlay` (main) listens on the same strings, on this view's own `ipc` only.
const TraceState = 'trace:state';
const TraceSelect = 'trace:select';
const TraceClose = 'trace:close';
const TraceTooltip = 'trace:tooltip';
const TraceCopyHost = 'trace:copy-host';
const TraceOpenHost = 'trace:open-host';

// The page has no zoom: stopping Ctrl+wheel here keeps Chromium's own pinch/ctrl-wheel zoom from acting on it.
window.addEventListener(
  'wheel',
  (event) => {
    if (event.ctrlKey) {
      event.preventDefault();
    }
  },
  { passive: false, capture: true },
);

let latestState: TracePageState | null = null;
const stateListeners = new Set<(state: TracePageState) => void>();
ipcRenderer.on(TraceState, (_event, state: TracePageState) => {
  latestState = state;
  stateListeners.forEach((listener) => listener(state));
});

const api: PortalogiaTraceApi = {
  onState: (listener) => {
    stateListeners.add(listener);
    if (latestState !== null) {
      listener(latestState);
    }
    return () => {
      stateListeners.delete(listener);
    };
  },
  select: (host) => ipcRenderer.send(TraceSelect, { host }),
  close: () => ipcRenderer.send(TraceClose),
  syncTooltip: (payload) => ipcRenderer.send(TraceTooltip, payload),
  copyHost: (host) => ipcRenderer.send(TraceCopyHost, { host }),
  openHost: (host) => ipcRenderer.send(TraceOpenHost, { host }),
};

contextBridge.exposeInMainWorld('portalogiaTrace', api satisfies PortalogiaTraceApi);
