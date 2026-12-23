// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-17

import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { test as base, E2E_MAIN, e2eEnv, expect, findTabPage, openInActiveTab, pressInTab, setTabState } from './fixtures';

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * The app launched to replay a recorded `tracert` (`data/tracert-sample.txt`) instead of probing, with every host
 * name mapped to a public address: real routes never decide these tests. IP literals (127.0.0.1) skip the mapping,
 * so their refusal is tested as it really happens. `userDataDir` is kept so a test can check what was written.
 */
const test = base.extend<{ userDataDir: string }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture signature requires the destructure even with no dependencies.
  userDataDir: async ({}, use) => {
    const dir = mkdtempSync(join(tmpdir(), 'portalogia-trace-'));
    await use(dir);
    rmSync(dir, { recursive: true, force: true });
  },
  electronApp: async ({ userDataDir }, use) => {
    const app = await electron.launch({
      args: [join(ROOT_DIR, E2E_MAIN), `--user-data-dir=${userDataDir}`],
      cwd: ROOT_DIR,
      env: e2eEnv({
        PORTALOGIA_TEST_TRACE_FIXTURE: join(ROOT_DIR, 'tests/e2e/data/tracert-sample.txt'),
        PORTALOGIA_TEST_TRACE_RESOLVE: '93.184.215.14',
      }),
    });
    await use(app);
    await app.close();
  },
});

/** Opens the trace view from the Tools sidebar's Trace, and returns its page. The Page section it's in needs the tab unfocused. */
async function openTrace(app: ElectronApplication, window: Page): Promise<Page> {
  await setTabState(app, window, 'unfocused');
  await window.getByRole('button', { name: 'Trace site' }).click();
  return traceReady(app);
}

/** Picks a host in the trace view's list, which traces it. */
async function pickHost(trace: Page, host: string): Promise<void> {
  await trace
    .getByRole('list', { name: 'Hosts this page loaded from' })
    .getByRole('listitem')
    .filter({ has: trace.locator('.trace-hosts__name').getByText(host, { exact: true }) })
    .locator('.trace-hosts__row')
    .click();
}

/** The trace view's page, once it has drawn (its keys and buttons only work from then). */
async function traceReady(app: ElectronApplication): Promise<Page> {
  const trace = await findTabPage(app, 'trace.html');
  await expect(trace.getByRole('button', { name: 'Close trace' })).toBeVisible();
  return trace;
}

test.describe('site tracing', () => {
  test('Trace sits under Home in the Tools sidebar, only once a web page has loaded', async ({ electronApp, window, server }) => {
    // The home tab: no page to trace.
    const trace = window.getByRole('button', { name: 'Trace site' });
    await expect(trace).toBeDisabled();
    await openInActiveTab(electronApp, window, server.url('/widgets'));
    // The Page section works only while the tab is unfocused.
    await expect(trace).toBeDisabled();
    await setTabState(electronApp, window, 'unfocused');
    await expect(trace).toBeEnabled();
    await expect(trace).toHaveAttribute('data-tooltip', /Trace site \(Ctrl\+Alt\+T\)/);
    const names = await window.locator('.tools-sidebar__tool .tools-sidebar__name').allTextContents();
    expect(names.indexOf('Trace')).toBe(names.indexOf('Home') + 1);
    expect(names.indexOf('Export')).toBe(names.indexOf('Trace') + 1);
    // Reload is only offered once the load is over (the address bar's percentage gone), and Trace has left the bar.
    await window.locator('.address-bar').hover();
    await expect(window.locator('.address-bar__reload')).toHaveCSS('opacity', '1');
    await expect(window.locator('.address-bar__trace')).toHaveCount(0);
  });

  test('the page tools are locked while the trace view is up', async ({ electronApp, window, server }) => {
    await openInActiveTab(electronApp, window, server.url('/widgets'));
    const pen = window.getByRole('button', { name: 'Turn on pen' });
    const laserPointer = window.getByRole('button', { name: 'Turn on laser pointer' });
    await setTabState(electronApp, window, 'editing');
    await expect(pen).toBeEnabled();
    await openTrace(electronApp, window);
    // Editing is what unlocks these tools; with the trace view over the page it doesn't.
    await setTabState(electronApp, window, 'editing');
    await expect(pen).toBeDisabled();
    await expect(laserPointer).toBeDisabled();
    await setTabState(electronApp, window, 'unfocused');
    await window.getByRole('button', { name: 'Close site trace' }).click();
    await setTabState(electronApp, window, 'editing');
    await expect(pen).toBeEnabled();
    await expect(laserPointer).toBeEnabled();
  });

  test('traces the page’s host on opening, from a replayed run: table, graph, close', async ({
    electronApp,
    window,
    server,
  }) => {
    await openInActiveTab(electronApp, window, server.url('/widgets'));
    const trace = await openTrace(electronApp, window);

    // Opening the view traces the page's own host straight away: no prompt, and the view never sits empty.
    const rows = trace.locator('.trace-table tbody tr');
    await expect(rows).toHaveCount(5, { timeout: 10_000 });
    // Finished, it says nothing more: the graph and table say it.
    await expect(trace.getByRole('status')).toHaveCount(0);
    await expect(rows.nth(0)).toContainText('Private network');
    await expect(rows.nth(2)).toContainText('No reply');
    await expect(rows.nth(1)).toContainText('AS15169');
    await expect(rows.nth(1)).toContainText('United States');
    await expect(trace.locator('.trace-graph__node--silent')).toHaveCount(1);
    await expect(trace.getByRole('img', { name: /^Hop 2: 8\.8\.8\.8/ })).toBeVisible();

    // Picking it again within the cooldown keeps the finished trace rather than starting another.
    await pickHost(trace, 'localhost');
    await expect(rows).toHaveCount(5);

    // The ✕ in the top-right corner goes back to the page, and the sidebar says the view is shut.
    await trace.getByRole('button', { name: 'Close trace' }).click();
    await expect(window.getByRole('button', { name: 'Trace site' })).toBeVisible();
  });

  test('a page on this computer is refused, and nothing is probed', async ({ electronApp, window, server }) => {
    // Reached from the page itself: the address bar reads a bare IP address as a search.
    const page = await openInActiveTab(electronApp, window, server.url('/widgets'));
    const local = server.url('/gadgets').replace('localhost', '127.0.0.1');
    await page.evaluate((url) => {
      window.location.href = url;
    }, local);
    await (await findTabPage(electronApp, '127.0.0.1')).waitForLoadState('load');
    const trace = await openTrace(electronApp, window);
    await expect(trace.getByRole('status')).toContainText("127.0.0.1 is this computer, so it wasn't traced.");
    await expect(trace.locator('.trace-table')).toHaveCount(0);
  });

  test('Escape and Ctrl+Alt+T close it; Ctrl+Alt+T opens it from the page', async ({ electronApp, window, server }) => {
    await openInActiveTab(electronApp, window, server.url('/widgets'));
    const open = window.getByRole('button', { name: 'Close site trace' });
    const shut = window.getByRole('button', { name: 'Trace site' });

    await pressInTab(electronApp, '/widgets', 'Control+Alt+T');
    const trace = await traceReady(electronApp);
    await expect(open).toBeVisible();
    await trace.keyboard.press('Escape');
    await expect(shut).toBeVisible();

    await pressInTab(electronApp, '/widgets', 'Control+Alt+T');
    await expect(open).toBeVisible();
    await pressInTab(electronApp, 'trace.html', 'Control+Alt+T');
    await expect(shut).toBeVisible();
  });

  test('navigating the tab closes the view; traces are never written to disk', async ({
    electronApp,
    window,
    server,
    userDataDir,
  }) => {
    await openInActiveTab(electronApp, window, server.url('/widgets'));
    const trace = await openTrace(electronApp, window);
    await expect(trace.locator('.trace-table tbody tr')).toHaveCount(5, { timeout: 10_000 });

    await openInActiveTab(electronApp, window, server.url('/gadgets'));
    await expect(window.getByRole('button', { name: 'Trace site' })).toBeVisible();

    // Nothing about tracing is written to the profile.
    const names = readdirSync(userDataDir);
    expect(names.filter((name) => /trace/i.test(name))).toEqual([]);
  });
});
