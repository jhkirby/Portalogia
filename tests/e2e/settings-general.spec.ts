// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import type { ElectronApplication, Page } from '@playwright/test';
import { clickMenuItem, expect, test } from './fixtures';

// Settings → General: the home page and new tabs follow it, and Reset all asks for RESET first.

async function openGeneral(window: Page) {
  await window.getByRole('button', { name: 'Settings', exact: true }).click();
  const popup = window.getByRole('dialog', { name: 'Settings' });
  await popup.getByRole('tab', { name: 'General' }).click();
  return popup;
}

/** Every page's address the app has open. */
async function openUrls(app: ElectronApplication): Promise<string[]> {
  return app.evaluate(({ webContents }) => webContents.getAllWebContents().map((contents) => contents.getURL()));
}

test.describe('settings: general', () => {
  test('a home page of your own opens in a new tab; a blank new tab when chosen', async ({
    electronApp,
    window,
    server,
  }) => {
    const popup = await openGeneral(window);
    await popup.getByRole('radio', { name: 'An address' }).click();
    const address = popup.getByRole('textbox', { name: 'Home page address' });
    await address.fill('not an address');
    await address.press('Enter');
    await expect(popup.getByText('Type a web address')).toBeVisible();
    await address.fill(server.url('/widgets'));
    await address.press('Enter');
    await expect(popup.getByText('Type a web address')).toHaveCount(0);
    // The first Escape takes the caret out of the address box; the second closes the popup.
    await window.keyboard.press('Escape');
    await window.keyboard.press('Escape');
    await expect(popup).toHaveCount(0);

    await clickMenuItem(electronApp, 'New Tab');
    await expect.poll(async () => (await openUrls(electronApp)).some((url) => url.endsWith('/widgets'))).toBe(true);

    const again = await openGeneral(window);
    await again.getByRole('radio', { name: 'Blank page' }).click();
    await window.keyboard.press('Escape');
    await expect(again).toHaveCount(0);
    await clickMenuItem(electronApp, 'New Tab');
    await expect.poll(async () => (await openUrls(electronApp)).includes('about:blank')).toBe(true);
  });

  test('Reset all asks for RESET, then puts every setting back', async ({ window }) => {
    const popup = await openGeneral(window);
    const suggestions = popup.getByRole('switch', { name: 'Search suggestions' });
    await suggestions.click();
    await expect(suggestions).toHaveAttribute('aria-checked', 'false');

    // The last of the two boxes: this row's, after Reset this category at the end of the page.
    const confirm = popup
      .locator('[data-setting="general.resetAll"]')
      .getByRole('textbox', { name: 'Type RESET to confirm' });
    await confirm.fill('RESET');
    await confirm.press('Enter');
    await expect(suggestions).toHaveAttribute('aria-checked', 'true');
  });
});
