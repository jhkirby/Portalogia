// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-17

import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ElectronApplication } from 'playwright';
import { test, expect, openInActiveTab, openNote, pressInTab } from './fixtures';

/** What the system clipboard holds as text. */
function clipboardText(app: ElectronApplication): Promise<string> {
  return app.evaluate(({ clipboard }) => clipboard.readText());
}

test.describe('the bar’s copy button', () => {
  test('a loaded web page’s address bar copies its address, from just left of Reload', async ({
    electronApp,
    window,
    server,
  }) => {
    await electronApp.evaluate(({ clipboard }) => clipboard.writeText('before'));
    const url = server.url('/tall');
    await openInActiveTab(electronApp, window, url);

    const bar = window.locator('form.address-bar');
    await bar.hover();
    const copy = bar.getByRole('button', { name: 'Copy to clipboard' });
    await expect(copy).toBeVisible();
    // Copy sits just left of Reload.
    const copyBox = (await copy.boundingBox())!;
    const reloadBox = (await bar.getByRole('button', { name: 'Reload' }).boundingBox())!;
    expect(copyBox.x + copyBox.width).toBeLessThanOrEqual(reloadBox.x);

    await copy.click();
    await expect.poll(() => clipboardText(electronApp)).toBe(url);
    await expect(bar.getByRole('button', { name: 'Copied' })).toBeVisible();
  });

  test('a web page’s own Copy button can write to the clipboard', async ({ electronApp, window, server }) => {
    await electronApp.evaluate(({ clipboard }) => clipboard.writeText('before'));
    const page = await openInActiveTab(electronApp, window, server.url('/copy'));
    await page.locator('#copy').click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { copyResult?: string }).copyResult)).toBe('ok');
    await expect.poll(() => clipboardText(electronApp)).toBe('copied by the page');
  });

  test('a note’s file bar copies its file name', async ({ electronApp, window }) => {
    await electronApp.evaluate(({ clipboard }) => clipboard.writeText('before'));
    const notePath = join(mkdtempSync(join(tmpdir(), 'portalogia-copy-bar-')), 'reading-list.md');
    writeFileSync(notePath, '# Reading list\n');
    await openNote(electronApp, window, notePath);

    const bar = window.locator('.file-bar');
    await expect(bar.getByLabel('File name')).toHaveValue('reading-list.md');
    await bar.hover();
    await bar.getByRole('button', { name: 'Copy to clipboard' }).click();
    await expect.poll(() => clipboardText(electronApp)).toBe('reading-list.md');
  });
});

test.describe('the stat bar’s “Copied N bytes”', () => {
  test('a copy in a web page shows its size in italics, left of the state badge, for three seconds', async ({
    electronApp,
    window,
    server,
  }) => {
    const page = await openInActiveTab(electronApp, window, server.url('/editor'));
    await page.locator('#box').selectText();
    await pressInTab(electronApp, '/editor', 'Control+C');
    await expect.poll(() => clipboardText(electronApp)).toBe('one two three');

    const notice = window.locator('.web-status .copied-notice');
    await expect(notice).toHaveText('Copied 13 bytes');
    await expect(notice).toHaveCSS('font-style', 'italic');
    const badge = window.locator('.web-status .content-state-badge');
    if ((await badge.count()) > 0) {
      // Both measured at one moment: the bar can be drawn again between two separate measurements.
      await expect
        .poll(() =>
          window.evaluate(() => {
            const noticeBox = document.querySelector('.web-status .copied-notice')?.getBoundingClientRect();
            const badgeBox = document.querySelector('.web-status .content-state-badge')?.getBoundingClientRect();
            return !!noticeBox && !!badgeBox && noticeBox.width > 0 && noticeBox.right <= badgeBox.left + 1;
          }),
        )
        .toBe(true);
    }
    // Up for three seconds, then gone.
    await window.waitForTimeout(2000);
    await expect(notice).toBeVisible();
    await expect(notice).toHaveCount(0, { timeout: 2500 });

    // The same text copied again says so again.
    await pressInTab(electronApp, '/editor', 'Control+C');
    await expect(notice).toHaveText('Copied 13 bytes');
  });

  test('a site’s own Copy button and the address bar’s copy button both show it', async ({
    electronApp,
    window,
    server,
  }) => {
    const page = await openInActiveTab(electronApp, window, server.url('/copy'));
    await page.locator('#copy').click();
    const notice = window.locator('.web-status .copied-notice');
    await expect(notice).toHaveText('Copied 18 bytes');

    const bar = window.locator('form.address-bar');
    await bar.hover();
    await bar.getByRole('button', { name: 'Copy to clipboard' }).click();
    await expect(notice).toHaveText(`Copied ${server.url('/copy').length} bytes`);
  });

  test('a note’s own stat bar shows it, from the file bar’s copy button', async ({ electronApp, window }) => {
    // An earlier test copies the same name, and only a change to the clipboard is announced.
    await electronApp.evaluate(({ clipboard }) => clipboard.writeText('before'));
    const notePath = join(mkdtempSync(join(tmpdir(), 'portalogia-copied-')), 'reading-list.md');
    writeFileSync(notePath, '# Reading list\n');
    const note = await openNote(electronApp, window, notePath);
    const bar = window.locator('.file-bar');
    await expect(bar.getByLabel('File name')).toHaveValue('reading-list.md');
    await bar.hover();
    await bar.getByRole('button', { name: 'Copy to clipboard' }).click();
    await expect(note.locator('.copied-notice')).toHaveText('Copied 15 bytes');
  });
});
