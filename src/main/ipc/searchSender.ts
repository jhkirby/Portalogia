// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-09

import { SEARCH_PAGE_PREFIX } from '@shared/search';

/** The parts of a sending frame the check reads (Electron's `WebFrameMain`). */
export interface SenderFrameLike {
  readonly url: string;
}

/**
 * Whether an IPC message really came from a results page: the top frame of a browser tab's page, showing
 * `portalogia://search`. A subframe, or any other page — including a website the tab went on to — is refused, so a
 * site can never search (and spend the month's quota), save a key, add bookmarks or save files through the search
 * channels. Kept free of Electron so it can be tested on its own.
 * @param event The IPC event's sender and sending frame.
 * @param resolveTab Finds the tab (and its window's manager) a page's `webContents` belongs to.
 * @returns The tab, or `null` when the sender isn't a results page.
 */
export function searchPageSenderOf<Contents extends { readonly mainFrame: unknown }, Tab>(
  event: { readonly sender: Contents; readonly senderFrame: SenderFrameLike | null },
  resolveTab: (contents: Contents) => Tab | undefined,
): Tab | null {
  const frame = event.senderFrame;
  if (!frame || frame !== event.sender.mainFrame || !frame.url.startsWith(SEARCH_PAGE_PREFIX)) {
    return null;
  }
  return resolveTab(event.sender) ?? null;
}
