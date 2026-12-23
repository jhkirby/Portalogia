// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-23

import { contextBridge, ipcRenderer } from 'electron';

// Hardcoded rather than imported from `@shared/ipc-contract` — see `tabZoom.ts`'s own comment on `ZoomApply`.
const TabGlobalPrivacyControl = 'tab:global-privacy-control';

// Privacy → Send Global Privacy Control: besides the `Sec-GPC` header (the ad blocker's), the page's own scripts can
// see it as `navigator.globalPrivacyControl`, as the standard says. Asked synchronously, before the page's scripts run.
if (ipcRenderer.sendSync(TabGlobalPrivacyControl) === true) {
  contextBridge.executeInMainWorld({
    func: () => {
      Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true, configurable: true });
    },
  });
}
