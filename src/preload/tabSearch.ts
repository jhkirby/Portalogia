// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import { contextBridge, ipcRenderer } from 'electron';
import type { PortalogiaSearchApi } from '@shared/ipc-contract';
import type { SearchBookmark } from '@shared/search';

// Channel names inlined as literals — see `terminal.ts` for why a sandboxed preload can't share the `IpcChannel`
// runtime object. `registerSearchIpc` (main) answers them only for a top frame showing `portalogia://search`.
const SearchFetch = 'search:fetch';
const SearchStatus = 'search:status';
const SearchSetKey = 'search:set-key';
const SearchBookmarks = 'search:bookmarks';
const SearchToggleBookmark = 'search:toggle-bookmark';
const SearchDownloadImage = 'search:download-image';
const SearchBookmarksChanged = 'search:bookmarks-changed';
/** The accent channel every tab page may ask (`pageSelectionAccent.ts`). */
const TabAccent = 'tab:accent';
/** The results page's address prefix (`SEARCH_PAGE_PREFIX`), inlined for the same reason. */
const SEARCH_PAGE_PREFIX = 'portalogia://search/';

// Every browser tab loads this preload (through `tabZoom.ts`), but only the results page gets the API: on any other
// page `window.portalogiaSearch` is simply not there. Main checks the sending frame again on every call, since a
// compromised page could reach `ipcRenderer` some other way.
if (window.location.href.startsWith(SEARCH_PAGE_PREFIX)) {
  const api: PortalogiaSearchApi = {
    fetch: (category, query, time, more) => ipcRenderer.invoke(SearchFetch, { category, query, time, more }),
    status: () => ipcRenderer.invoke(SearchStatus),
    setKey: (key) => ipcRenderer.invoke(SearchSetKey, { key }),
    bookmarks: () => ipcRenderer.invoke(SearchBookmarks),
    toggleBookmark: (title, url) => ipcRenderer.invoke(SearchToggleBookmark, { title, url }),
    onBookmarksChanged: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: unknown): void => {
        if (Array.isArray(payload)) {
          listener(
            payload.filter(
              (item): item is SearchBookmark =>
                typeof item === 'object' && item !== null && typeof item.url === 'string' && typeof item.title === 'string',
            ),
          );
        }
      };
      ipcRenderer.on(SearchBookmarksChanged, handler);
      return () => ipcRenderer.removeListener(SearchBookmarksChanged, handler);
    },
    downloadImage: (imageUrl, title) => ipcRenderer.invoke(SearchDownloadImage, { imageUrl, title }),
    accent: () => {
      try {
        const rgb = ipcRenderer.sendSync(TabAccent) as { r?: unknown; g?: unknown; b?: unknown } | null;
        return rgb && typeof rgb.r === 'number' && typeof rgb.g === 'number' && typeof rgb.b === 'number'
          ? { r: rgb.r, g: rgb.g, b: rgb.b }
          : null;
      } catch {
        return null;
      }
    },
  };
  contextBridge.exposeInMainWorld('portalogiaSearch', api satisfies PortalogiaSearchApi);
}
