// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-23

import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// Settings → Layout: the tab limit (lowering it closes nothing), new tabs next to the active one, the sidebars
// swapped, toolbar buttons hidden and reordered, and the status items and clock.

async function openLayout(window: Page) {
  await window.getByRole('button', { name: 'Settings', exact: true }).click();
  const popup = window.getByRole('dialog', { name: 'Settings' });
  await popup.getByRole('tab', { name: 'Layout' }).click();
  return popup;
}

async function closeSettings(window: Page) {
  await window.getByRole('dialog', { name: 'Settings' }).getByRole('button', { name: 'Close' }).click();
  await expect(window.getByRole('dialog', { name: 'Settings' })).toHaveCount(0);
}

function setLayout(window: Page, patch: Record<string, unknown>) {
  return window.evaluate((value) => window.portalogia.setSettings('layout', value), patch);
}

test.describe('settings: layout', () => {
  test('a limit of 3 removes "+" at 3 tabs; lowering it to 2 keeps all 3', async ({ window }) => {
    const tabs = window.getByRole('tablist', { name: 'Open tabs' }).getByRole('tab');
    const newTab = window.getByRole('button', { name: 'New tab', exact: true });
    await setLayout(window, { maxTabsPerWorkspace: 3 });
    while ((await tabs.count()) < 3) {
      await window.evaluate(() => window.portalogia.createTab());
    }
    await expect(newTab).toHaveCount(0);
    // Main refuses a fourth even past the button.
    await window.evaluate(() => window.portalogia.createTab());
    await window.waitForTimeout(300);
    await expect(tabs).toHaveCount(3);

    await setLayout(window, { maxTabsPerWorkspace: 2 });
    await window.waitForTimeout(300);
    await expect(tabs).toHaveCount(3);
    await expect(newTab).toHaveCount(0);
  });

  test('new tabs open next to the active tab when set', async ({ window }) => {
    const tabs = window.getByRole('tablist', { name: 'Open tabs' }).getByRole('tab');
    await window.evaluate(() => window.portalogia.createTab());
    await window.evaluate(() => window.portalogia.createTab());
    await expect(tabs).toHaveCount(3);
    await tabs.first().click();
    await setLayout(window, { newTabPosition: 'next' });
    await window.evaluate(() => window.portalogia.createTab());
    await expect(tabs).toHaveCount(4);
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  });

  test('Swap Sidebars puts the workspaces on the right and the page beside them', async ({ electronApp, window }) => {
    const sidebarX = () => window.evaluate(() => document.querySelector('.sidebar')?.getBoundingClientRect().x ?? -1);
    expect(await sidebarX()).toBe(0);
    // The page's own view: the window's child that shows the home page, as its left and right edges.
    const pageX = () =>
      electronApp.evaluate(({ BrowserWindow }) => {
        for (const win of BrowserWindow.getAllWindows()) {
          for (const view of win.contentView.children) {
            const url = (view as Electron.WebContentsView).webContents?.getURL() ?? '';
            if (url.includes('home')) {
              const { x, width } = view.getBounds();
              return { left: x, right: x + width };
            }
          }
        }
        return null;
      });
    const popup = await openLayout(window);
    await popup.getByRole('button', { name: 'Swap Sidebars' }).click();
    await closeSettings(window);
    const width = await window.evaluate(() => document.documentElement.clientWidth);
    await expect.poll(sidebarX).toBeGreaterThan(width / 2);
    const toolsRight = await window.evaluate(
      () => document.querySelector('.tools-sidebar')?.getBoundingClientRect().right ?? -1,
    );
    expect(toolsRight).toBeGreaterThan(0);
    expect(toolsRight).toBeLessThan(width / 2);
    // The page sits between the two: past the tools on the left, short of the workspaces on the right.
    const sidebarLeft = await sidebarX();
    await expect.poll(async () => (await pageX())?.right ?? Infinity).toBeLessThanOrEqual(sidebarLeft);
    expect((await pageX())?.left ?? -1).toBeGreaterThanOrEqual(toolsRight);
  });

  test('a hidden toolbar button goes; a moved one moves', async ({ window }) => {
    const find = window.getByRole('button', { name: 'Find', exact: true });
    await expect(find).toBeVisible();
    const popup = await openLayout(window);
    await popup.getByRole('switch', { name: 'Show Find' }).click();
    await expect(find).toHaveCount(0);

    // Alt+Up on Search Tabs' handle puts it before Move Tab to Workspace.
    await popup.getByRole('button', { name: 'Move Search Tabs' }).focus();
    await window.keyboard.press('Alt+ArrowUp');
    const order = await window.evaluate(async () => (await window.portalogia.getSettings()).layout.toolbarOrder);
    expect(order.indexOf('searchTabs')).toBeLessThan(order.indexOf('move'));
    await closeSettings(window);
    const labels = await window
      .locator('.page-actions > button')
      .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')));
    expect(labels.indexOf('Search tabs')).toBeLessThan(labels.indexOf('Move tab to workspace'));
  });

  test('status items hide, and the clock can read 12-hour without seconds', async ({ window }) => {
    await expect(window.locator('.titlebar-clock__time')).toHaveText(/^\d{2}:\d{2}:\d{2}/);
    await setLayout(window, { clock24h: false, clockSeconds: false });
    await expect(window.locator('.titlebar-clock__time')).toHaveText(/^\d{1,2}:\d{2} (AM|PM)/);
    await setLayout(window, { statusHidden: ['clock'] });
    await expect(window.locator('.titlebar-clock__time')).toHaveCount(0);
  });
});
