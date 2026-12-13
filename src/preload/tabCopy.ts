// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-12

import { ipcRenderer } from 'electron';

// A copy or cut in a web page (Ctrl+C, Ctrl+X): main reads what went on the clipboard and shows its size in the stat
// bar ("Copied N bytes", `CopyNotifier`). Said for every copy, even of the same text as the last; a site's script
// writing to the clipboard fires no event, and main finds that one by watching the clipboard. Hardcoded rather than
// imported from `@shared` — see `tabZoom.ts`'s imports.
const TabPageCopied = 'tab:page-copied';

const report = (): void => ipcRenderer.send(TabPageCopied);
window.addEventListener('copy', report, true);
window.addEventListener('cut', report, true);
