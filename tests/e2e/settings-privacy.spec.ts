// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import type { Page } from '@playwright/test';
import { clickMenuItem, expect, findTabPage, openInActiveTab, test } from './fixtures';
import type { ElectronApplication } from '@playwright/test';

// Settings → Privacy: the tracking headers follow their switches, Clear browsing data empties the History tab, the
// weather's one city is picked from what's typed, and the rows moved to tabs of their own are gone.

async function openPrivacy(window: Page) {
  await window.getByRole('button', { name: 'Settings', exact: true }).click();
  const popup = window.getByRole('dialog', { name: 'Settings' });
  await popup.getByRole('tab', { name: 'Privacy' }).click();
  return popup;
}

async function closePopup(window: Page) {
  const popup = window.getByRole('dialog', { name: 'Settings' });
  await window.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(popup).toHaveCount(0);
}

test.describe('settings: privacy', () => {
  test('Do Not Track and Global Privacy Control are sent, until switched off', async ({
    electronApp,
    window,
    server,
  }) => {
    const page = await openInActiveTab(electronApp, window, server.url('/headers'));
    await expect(page.locator('#dnt')).toHaveText('DNT 1');
    await expect(page.locator('#gpc')).toHaveText('GPC 1');
    expect(
      await page.evaluate(() => (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl),
    ).toBe(true);

    const popup = await openPrivacy(window);
    await popup.getByRole('switch', { name: 'Send Do Not Track' }).click();
    await popup.getByRole('switch', { name: 'Send Global Privacy Control' }).click();
    await expect(popup.getByRole('switch', { name: 'Send Do Not Track' })).toHaveAttribute('aria-checked', 'false');
    await closePopup(window);

    await page.reload();
    await expect(page.locator('#dnt')).toHaveText('DNT none');
    await expect(page.locator('#gpc')).toHaveText('GPC none');
    expect(
      await page.evaluate(() => (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl),
    ).toBeFalsy();
  });

  test('clearing the history for all time empties the History tab', async ({ electronApp, window, server }) => {
    await openInActiveTab(electronApp, window, server.url('/widgets'));
    await clickMenuItem(electronApp, 'New History Tab');
    const history = await findTabPage(electronApp, 'history.html');
    await expect(history.getByRole('cell', { name: server.url('/widgets') }).first()).toBeVisible();

    const popup = await openPrivacy(window);
    // History only, for all time.
    await expect(popup.getByRole('switch', { name: 'Clear history' })).toHaveAttribute('aria-checked', 'true');
    await popup.getByRole('switch', { name: 'Clear the cache' }).click();
    await popup.getByRole('switch', { name: 'Clear recent searches' }).click();
    // The drop-down's list is drawn in an overlay of its own: chosen from the keyboard (All Time is the last).
    const from = popup.getByRole('combobox', { name: 'Clear from' });
    await from.focus();
    await from.press('ArrowDown');
    await from.press('End');
    await from.press('Enter');
    await expect(from).toContainText('All Time');
    const confirm = popup.getByRole('textbox', { name: 'Type DELETE to confirm' });
    await confirm.pressSequentially('DELETE');
    await confirm.press('Enter');
    await expect(popup.getByText('Cleared.')).toBeVisible();
    await closePopup(window);

    await expect(history.locator('.history__empty')).toBeVisible();
  });

  test('the ad blocker allowlist and the cookie site lists are no longer rows here', async ({ window }) => {
    const popup = await openPrivacy(window);
    await expect(popup.getByText('Block ads', { exact: true })).toBeVisible();
    for (const gone of ['Sites where blocking is off', 'Keep cookies for', 'Clear cookies when the app closes']) {
      await expect(popup.getByText(gone, { exact: true })).toHaveCount(0);
    }
  });

  test('the weather is off until turned on; its one city is picked from the matches as it is typed', async ({
    electronApp,
    window,
  }) => {
    await answerCitySearch(electronApp);
    const popup = await openPrivacy(window);
    await expect(popup.getByRole('switch', { name: 'Show the weather' })).toHaveAttribute('aria-checked', 'false');
    await expect(window.locator('.titlebar-clock__temperature')).toHaveCount(0);

    const box = popup.getByRole('combobox', { name: 'City' });
    await expect(box).toHaveAttribute('placeholder', 'Type a city');
    await box.click();
    await box.pressSequentially('Spring');
    // No Enter: the matches open on their own, and Down then Enter takes the second.
    await expect(box).toHaveAttribute('aria-expanded', 'true');
    await box.press('ArrowDown');
    await box.press('Enter');
    await expect(box).toHaveValue('Springfield, Missouri, United States');
    await expect
      .poll(() => window.evaluate(async () => (await window.portalogia.getSettings()).privacy.weatherCities))
      .toEqual([{ name: 'Springfield, Missouri, United States', latitude: 37.2, longitude: -93.3 }]);

    // Picking again replaces it: one city at most.
    await box.click();
    await box.fill('Springfield, Illinois');
    await expect(box).toHaveAttribute('aria-expanded', 'true');
    await box.press('Enter');
    await expect
      .poll(() => window.evaluate(async () => (await window.portalogia.getSettings()).privacy.weatherCities))
      .toEqual([{ name: 'Springfield, Illinois, United States', latitude: 39.8, longitude: -89.6 }]);

    // Emptied and left: no city, so the location comes from the IP address again.
    await box.fill('');
    await box.press('Enter');
    await expect
      .poll(() => window.evaluate(async () => (await window.portalogia.getSettings()).privacy.weatherCities))
      .toEqual([]);
  });
});

/** Answers the place search with two fixed places, rather than asking Open-Meteo. */
async function answerCitySearch(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('settings:find-city');
    ipcMain.handle('settings:find-city', () => ({
      ok: true,
      data: [
        { name: 'Springfield, Illinois, United States', latitude: 39.8, longitude: -89.6 },
        { name: 'Springfield, Missouri, United States', latitude: 37.2, longitude: -93.3 },
      ],
    }));
  });
}
