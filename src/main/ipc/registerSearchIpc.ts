// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-17

import { app, BrowserWindow, dialog, ipcMain, net, type IpcMainInvokeEvent, type WebContents } from 'electron';
import type { ZodType } from 'zod';
import { IpcChannel, type SearchDownloadResult, type SearchStatus } from '@shared/ipc-contract';
import {
  searchDownloadImageRequestSchema,
  searchFetchRequestSchema,
  searchSetKeyRequestSchema,
  searchToggleBookmarkRequestSchema,
} from '@shared/ipc-schemas';
import type { TabManager } from '../browser/TabManager';
import { downloadImage } from '../search/imageDownload';
import type { SearchService } from '../search/SearchService';
import { searchPageSenderOf } from './searchSender';
import { markFromInternet } from '../platform/markOfTheWeb';

/** The sender of a results page's request, checked: its tab and the window manager that owns it. */
interface SearchPageSender {
  readonly tabId: string;
  readonly manager: TabManager;
}

/**
 * Registers the search channels: the chrome's two (handled with the other tab channels in `registerTabIpc`) are not
 * here; these are the results page's. Each validates its payload, then checks the sender (`searchPageSenderOf`)
 * before doing anything. Call once for the app's lifetime.
 * @param search The search service.
 * @param resolveTabForContents Finds the tab (and its window's manager) a page's `webContents` belongs to.
 */
export function registerSearchIpc(
  search: SearchService,
  resolveTabForContents: (contents: WebContents) => SearchPageSender | undefined,
): void {
  /** Registers one results-page channel. A refused sender or a malformed request rejects the call. */
  function handlePage<T, R>(
    channel: string,
    schema: ZodType<T> | null,
    action: (request: T, sender: SearchPageSender, event: IpcMainInvokeEvent) => R | Promise<R>,
  ): void {
    ipcMain.handle(channel, async (event, rawRequest: unknown) => {
      const sender = searchPageSenderOf(event, resolveTabForContents);
      if (!sender) {
        throw new Error('Only the search results page may use this.');
      }
      let request = undefined as T;
      if (schema) {
        const parsed = schema.safeParse(rawRequest);
        if (!parsed.success) {
          throw new Error('Invalid request.');
        }
        request = parsed.data;
      }
      return action(request, sender, event);
    });
  }

  handlePage(IpcChannel.SearchFetch, searchFetchRequestSchema, (request, sender) =>
    search.fetch(sender.tabId, request.category, request.query, request.time, request.more),
  );
  handlePage(IpcChannel.SearchStatus, null, (): SearchStatus => ({ hasKey: search.hasKey(), quota: search.getQuota() }));
  handlePage(IpcChannel.SearchSetKey, searchSetKeyRequestSchema, (request) => search.setKey(request.key));
  handlePage(IpcChannel.SearchBookmarks, null, (_request, sender) => sender.manager.bookmarkedPages());
  handlePage(IpcChannel.SearchToggleBookmark, searchToggleBookmarkRequestSchema, (request, sender) =>
    sender.manager.toggleBookmarkUrl(sender.tabId, request.title, request.url),
  );
  handlePage(
    IpcChannel.SearchDownloadImage,
    searchDownloadImageRequestSchema,
    async (request, _sender, event): Promise<SearchDownloadResult> => {
      const window = BrowserWindow.fromWebContents(event.sender);
      const result = await downloadImage(request.imageUrl, request.title, {
        defaultFolder: app.getPath('pictures'),
        chooseSavePath: async (defaultPath) => {
          const options = {
            title: 'Save image',
            defaultPath,
            filters: [
              { name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'avif', 'bmp'] },
              { name: 'All files', extensions: ['*'] },
            ],
          };
          const chosen = window ? await dialog.showSaveDialog(window, options) : await dialog.showSaveDialog(options);
          return chosen.canceled || !chosen.filePath ? null : chosen.filePath;
        },
        // The page's own session, so the download is fetched the way the page itself would load the image.
        fetchImage: (url) => (event.sender.isDestroyed() ? net.fetch(url) : event.sender.session.fetch(url)),
        markDownloaded: markFromInternet,
      });
      return result.ok ? { ok: true } : { ok: false, reason: result.reason };
    },
  );
}
