// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, expect, openNote } from './fixtures';

// No page can make the app request a file on another computer (SEC-002): Windows would send the user's sign-in to
// that host. A note's page is on the app's own scheme, so it can't name a `file:` address at all; and any page that
// can (a `file:` page) has its requests for one stopped by the app before they're sent.

/** A note whose HTML names a share eight ways: a style background, a picture, an SVG image and an inline span's
 * style, each as a `file:` address and as a protocol-relative one. */
const NOTE = `# Note
<div style="width:20px;height:20px;background:url(//share-host.invalid/share/css.png)">x</div>
<div style="width:20px;height:20px;background:url(file://share-host.invalid/share/css-file.png)">x</div>

<img src="//share-host.invalid/share/img.png"> <img src="file://share-host.invalid/share/img-file.png">

<svg width="10" height="10"><image href="//share-host.invalid/share/svg.png" width="10" height="10"/></svg>
<svg width="10" height="10"><image href="file://share-host.invalid/share/svg-file.png" width="10" height="10"/></svg>

inline <span style="background-image:url(//share-host.invalid/share/span.png)">y</span>
<span style="background-image:url(file://share-host.invalid/share/span-file.png)">z</span>
`;

/** A `file:` page asking for two pictures on a share. */
const FILE_PAGE = `<!doctype html><body>
<img src="file://share-host.invalid/share/page.png">
<div style="width:20px;height:20px;background:url(file:////share-host.invalid/share/page-css.png)"></div>
</body>`;

test.describe('network shares', () => {
  test("a note's pictures and styles on another computer are never requested", async ({ electronApp, window }) => {
    const folder = mkdtempSync(join(tmpdir(), 'portalogia-e2e-share-'));
    try {
      const notePath = join(folder, 'note.md');
      writeFileSync(notePath, NOTE);
      const pagePath = join(folder, 'page.html');
      writeFileSync(pagePath, FILE_PAGE);
      // Records how each `file:` request for the host ended. These take the place of the app's own listeners (its
      // download counters), for this test only: Electron keeps one listener per event.
      await electronApp.evaluate(({ session }) => {
        const ended: string[] = [];
        (globalThis as unknown as { shareRequests: string[] }).shareRequests = ended;
        const record = (details: { url: string; error?: string }): void => {
          if (details.url.includes('share-host.invalid')) {
            ended.push(`${details.url.split('/').pop()} ${details.error ?? 'completed'}`);
          }
        };
        session.defaultSession.webRequest.onErrorOccurred({ urls: ['file://*/*'] }, record);
        session.defaultSession.webRequest.onCompleted({ urls: ['file://*/*'] }, record);
      });
      const ended = (): Promise<string[]> =>
        electronApp.evaluate(() => [...(globalThis as unknown as { shareRequests: string[] }).shareRequests].sort());

      const note = await openNote(electronApp, window, notePath);
      await expect(note.getByText('inline')).toBeVisible();
      // Long enough for the note's pictures and styles to have been asked for.
      await note.waitForTimeout(1_000);
      expect(await ended()).toEqual([]);

      // The guard behind it: a page that can ask for a `file:` address, in the app's session, is stopped.
      await electronApp.evaluate(async ({ BrowserWindow }, url) => {
        const page = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
        await page.loadURL(url);
        setTimeout(() => page.destroy(), 3_000);
      }, pathToFileURL(pagePath).href);
      await expect.poll(ended).toEqual(['page-css.png net::ERR_BLOCKED_BY_CLIENT', 'page.png net::ERR_BLOCKED_BY_CLIENT']);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
