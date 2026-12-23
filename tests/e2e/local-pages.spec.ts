// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page } from '@playwright/test';
import { test, expect, findTabPage } from './fixtures';

// A web page opened from the computer (SEC-003) is served under an address of its own that reaches only its own
// folder, and reaches the internet only once its tab's network button allows it.

let server: Server;
let webUrl = '';
/** Every path the page reached on the web server, in order. */
const hits: string[] = [];
let root = '';
let pagePath = '';

test.beforeAll(async () => {
  server = createServer((request, response) => {
    hits.push(request.url ?? '');
    response.writeHead(200, { 'content-type': 'text/plain', 'access-control-allow-origin': '*' }).end('reached');
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  webUrl = `http://localhost:${(server.address() as AddressInfo).port}`;

  root = mkdtempSync(join(tmpdir(), 'portalogia-e2e-local-'));
  mkdirSync(join(root, 'site'));
  writeFileSync(join(root, 'private.txt'), 'secret-outside');
  writeFileSync(join(root, 'site', 'data.txt'), 'own data');
  pagePath = join(root, 'site', 'page.html');
  writeFileSync(
    pagePath,
    `<!doctype html><title>Local page</title>
<img src="${webUrl}/on-load.png">
<a id="away" href="${webUrl}/link">away</a>
<script>
  async function attempt(address) {
    try {
      return await (await fetch(address)).text();
    } catch {
      return 'failed';
    }
  }
  window.probe = async () => ({
    own: await attempt('data.txt'),
    escape: await attempt('..%2fprivate.txt'),
    file: await attempt(${JSON.stringify(pathToFileURL(join(root, 'private.txt')).toString())}),
    web: await attempt('${webUrl}/fetch'),
  });
</script>`,
  );
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  rmSync(root, { recursive: true, force: true });
});

/** What the page's script could reach. */
function probe(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => (window as unknown as { probe: () => Promise<Record<string, string>> }).probe());
}

test.describe('pages opened from the computer', () => {
  test('reach their own folder only, and the internet only once allowed', async ({ electronApp, window }) => {
    // The open dialog answers with the page, as if the user had picked it.
    await electronApp.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] });
    }, pagePath);
    await window.evaluate(async () => {
      const state = await window.portalogia.getState();
      if (state.ok && state.data.activeTabId) {
        await window.portalogia.openLocalPage(state.data.activeTabId);
      }
    });
    const page = await findTabPage(electronApp, 'portalogia-local://');
    await page.waitForLoadState('load');
    expect(page.url()).toMatch(/^portalogia-local:\/\/[0-9a-f]{32}\/page\.html$/);

    // Its own folder, yes; the folder above, a file: address, and the web, no.
    const blocked = await probe(page);
    expect(blocked.own).toBe('own data');
    expect(blocked.escape).not.toContain('secret-outside');
    expect(blocked.file).toBe('failed');
    expect(blocked.web).toBe('failed');

    // Nor can it leave for the web on its own.
    // The click asks for a navigation that's refused: nothing to wait for.
    await page.click('#away', { noWaitAfter: true });
    await page.evaluate((address) => {
      window.location.href = address;
    }, `${webUrl}/location`);
    await page.waitForTimeout(500);
    expect(page.url()).toMatch(/^portalogia-local:/);
    expect(hits).toEqual([]);

    // A local page has no site: its network button stands where the ad blocker and autofill would.
    await expect(window.getByRole('button', { name: /ad blocker for/ })).toHaveCount(0);
    await expect(window.getByRole('button', { name: /secrets autofill/ })).toHaveCount(0);
    const allow = window.getByRole('button', { name: 'Allow internet for this local page' });
    await expect(allow).toHaveAttribute('aria-pressed', 'false');

    // Allowed: the same page reaches the web, with no reload.
    await allow.click();
    await expect(window.getByRole('button', { name: 'Block internet for this local page' })).toHaveAttribute('aria-pressed', 'true');
    expect((await probe(page)).web).toBe('reached');
    expect(hits).toEqual(['/fetch']);
  });
});
