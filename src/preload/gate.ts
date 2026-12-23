// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { contextBridge, ipcRenderer } from 'electron';
import type { PasswordResult } from '@shared/passwordRules';
import type { GateMode, PortalogiaGateApi } from '@shared/ipc-contract';

// The password screen's preload (`setup.html`): the setup screen, the login screen, and the cover an idle app is
// locked behind. It offers only the password and the window's own two buttons — nothing of the app's API, no
// clipboard, no tabs or files — so the page can't reach anything until the password is given. Channel names are
// inlined as literals: a sandboxed preload can't share the `IpcChannel` runtime object (see `terminal.ts`).
const GateMode = 'gate:mode';
const GateSetPassword = 'gate:set-password';
const GateUnlock = 'gate:unlock';
const GateMinimize = 'gate:minimize';
const GateClose = 'gate:close';
const UiTitlebarPointer = 'ui:titlebar-pointer';
const UiTitlebarPointerPosition = 'ui:titlebar-pointer-position';

/** Subscribes to one channel main sends on; returns the unsubscribe. */
function listen<T>(channel: string, listener: (value: T) => void): () => void {
  const handler = (_event: Electron.IpcRendererEvent, value: T): void => listener(value);
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.removeListener(channel, handler);
  };
}

const api: PortalogiaGateApi = {
  mode: () => ipcRenderer.invoke(GateMode) as Promise<GateMode>,
  setPassword: (password) => ipcRenderer.invoke(GateSetPassword, { password }) as Promise<PasswordResult>,
  unlock: (password) => ipcRenderer.invoke(GateUnlock, { password }) as Promise<PasswordResult>,
  minimize: () => ipcRenderer.send(GateMinimize),
  close: () => ipcRenderer.send(GateClose),
  onTitlebarPointer: (listener) => listen<boolean>(UiTitlebarPointer, listener),
  onTitlebarPointerPosition: (listener) => listen<{ x: number; y: number }>(UiTitlebarPointerPosition, listener),
};

contextBridge.exposeInMainWorld('portalogiaGate', api satisfies PortalogiaGateApi);
