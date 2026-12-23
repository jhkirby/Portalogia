// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import type { ElectronApplication, Page } from '@playwright/test';
import { expect, pressInChrome, test } from './fixtures';

// Settings → Keybindings: a key recorded for a command goes to the menu, main's own key handling and the tooltips;
// a key another command has is moved only when asked; reserved keys are refused.

async function openKeybindings(window: Page) {
  await window.getByRole('button', { name: 'Settings', exact: true }).click();
  const popup = window.getByRole('dialog', { name: 'Settings' });
  await popup.getByRole('tab', { name: 'Keybindings' }).click();
  return popup;
}

/** The accelerator of the shown application-menu item with this label. */
function menuAccelerator(app: ElectronApplication, label: string): Promise<string | null> {
  return app.evaluate(({ Menu }, wanted) => {
    const search = (items: Electron.MenuItem[]): Electron.MenuItem | undefined => {
      for (const item of items) {
        if (item.label === wanted && item.visible) {
          return item;
        }
        const nested = item.submenu ? search(item.submenu.items) : undefined;
        if (nested) {
          return nested;
        }
      }
      return undefined;
    };
    return search(Menu.getApplicationMenu()?.items ?? [])?.accelerator ?? null;
  }, label);
}

function overrides(window: Page) {
  return window.evaluate(async () => (await window.portalogia.getSettings()).keybindings.overrides);
}

test.describe('settings: keybindings', () => {
  test('recording Ctrl+Shift+K for Search Tabs moves it in the menu and the tooltip', async ({
    electronApp,
    window,
  }) => {
    expect(await menuAccelerator(electronApp, 'Search Tabs…')).toBe('CmdOrCtrl+K');
    const popup = await openKeybindings(window);
    await popup.getByRole('button', { name: 'Search Tabs: Ctrl+K. Change' }).click();
    await expect(popup.getByRole('status')).toContainText('Press Keys');
    await window.keyboard.press('Control+Shift+K');
    await expect(popup.getByRole('status')).toContainText('Ctrl+Shift+K');
    await window.keyboard.press('Enter');
    await expect.poll(() => overrides(window)).toEqual({ searchTabs: ['Ctrl+Shift+K'] });
    await expect(popup.getByRole('button', { name: 'Search Tabs: Ctrl+Shift+K. Change' })).toBeVisible();
    // The popup stayed open: Enter and the recorded keys were the recorder's.
    await expect(popup).toBeVisible();

    await expect.poll(() => menuAccelerator(electronApp, 'Search Tabs…')).toBe('CmdOrCtrl+Shift+K');
    await popup.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(window.getByRole('button', { name: 'Search tabs', exact: true })).toHaveAttribute(
      'data-tooltip',
      'Search tabs (Ctrl+Shift+K)',
    );
  });

  test("main's own shortcuts follow the new keys, and the old ones stop", async ({ electronApp, window }) => {
    await window.evaluate(() =>
      window.portalogia.setSettings('keybindings', { overrides: { focusAddressBar: ['Ctrl+Alt+J'] } }),
    );
    const box = window.getByRole('combobox', { name: 'Search the internet...' });
    await window.getByRole('button', { name: 'Search tabs', exact: true }).focus();
    await pressInChrome(electronApp, 'Control+/');
    await window.waitForTimeout(300);
    await expect(box).not.toBeFocused();
    await pressInChrome(electronApp, 'Control+Alt+J');
    await expect(box).toBeFocused();
  });

  test('a key another command has is moved only after Replace; a reserved key is refused', async ({ window }) => {
    const popup = await openKeybindings(window);
    await popup.getByRole('button', { name: 'Search Tabs: Ctrl+K. Change' }).click();

    await window.keyboard.press('Control+C');
    await expect(popup.getByRole('status')).toContainText('Kept for Copy.');
    await window.keyboard.press('Enter');
    expect(await overrides(window)).toEqual({});

    await window.keyboard.press('Control+F');
    await expect(popup.getByRole('status')).toContainText('Used by Find. Replace?');
    await popup.getByRole('button', { name: 'Replace' }).click();
    await expect.poll(() => overrides(window)).toEqual({ searchTabs: ['Ctrl+F'], find: [] });

    // Find has no keys left.
    await expect(popup.getByRole('button', { name: /^Find: / })).toHaveCount(0);
  });
});
