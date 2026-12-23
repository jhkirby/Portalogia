// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

import { test, expect, openInActiveTab } from './fixtures';

// The ad blocker starts from the engine the app ships (built from pinned, hash-checked lists, SEC-012): an ad
// network's script asked for by a page is stopped before it is sent.

const AD_SCRIPT = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js';

test.describe('ad blocker', () => {
  test('an ad network’s script is stopped before it is sent', async ({ electronApp, window, server }) => {
    // Records how requests for the ad host ended. This takes the place of the app's own error listener (its download
    // counters), for this test only: Electron keeps one listener per event.
    await electronApp.evaluate(({ session }) => {
      const ended: string[] = [];
      (globalThis as unknown as { adRequests: string[] }).adRequests = ended;
      session.defaultSession.webRequest.onErrorOccurred({ urls: ['https://pagead2.googlesyndication.com/*'] }, (details) => {
        ended.push(details.error);
      });
    });
    const page = await openInActiveTab(electronApp, window, server.url('/widgets?adblock'));
    // The engine loads as the app starts: ask again until it answers.
    await expect
      .poll(
        async () => {
          await page.evaluate((src) => {
            const script = document.createElement('script');
            script.src = `${src}?${Math.random()}`;
            document.head.appendChild(script);
          }, AD_SCRIPT);
          return electronApp.evaluate(() => (globalThis as unknown as { adRequests: string[] }).adRequests);
        },
        { timeout: 20_000 },
      )
      .toContain('net::ERR_BLOCKED_BY_CLIENT');
  });
});
