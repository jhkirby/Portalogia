// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import { test, expect, openInActiveTab, pressInChrome } from './fixtures';

test.describe('focus mode', () => {
  test('toggling focus mode hides the workspace/tab row and back', async ({ window }) => {
    const tabRow = window.getByRole('tablist', { name: 'Open tabs' });
    await expect(tabRow).toBeVisible();

    const enter = window.getByRole('button', { name: 'Enter Focus Mode' });
    await enter.click();

    // App.tsx doesn't render `.tab-row` at all while focusMode is on.
    await expect(tabRow).toBeHidden();
    const exit = window.getByRole('button', { name: 'Exit Focus Mode' });
    await expect(exit).toHaveAttribute('aria-pressed', 'true');

    await exit.click();
    await expect(tabRow).toBeVisible();
  });

  test('Ctrl+/ in Focus Mode brings the address bar up in the middle, over the blurred page; Escape or a go closes it', async ({
    electronApp,
    window,
    server,
  }) => {
    await openInActiveTab(electronApp, window, server.url('/tall'));
    await window.getByRole('button', { name: 'Enter Focus Mode' }).click();
    const centered = window.getByRole('dialog', { name: 'Search or go to an address' });

    await pressInChrome(electronApp, 'Control+/');
    await expect(centered).toBeVisible();
    const box = centered.getByRole('combobox');
    await expect(box).toBeFocused();
    // In the middle of the window, and the page behind it is a blurred still.
    const rect = await centered.boundingBox();
    const size = await window.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    expect(rect).not.toBeNull();
    expect(Math.abs(rect!.y + rect!.height / 2 - size.height / 2)).toBeLessThan(size.height * 0.1);
    await expect(window.locator('.focus-search__backdrop .bookmark-popup__preview')).toBeVisible();

    await box.press('Escape');
    await expect(centered).toBeHidden();
    // Still in Focus Mode.
    await expect(window.locator('.app--focus-mode')).toHaveCount(1);

    await pressInChrome(electronApp, 'Control+/');
    await expect(centered).toBeVisible();
    await centered.getByRole('combobox').fill(server.url('/'));
    await centered.getByRole('combobox').press('Enter');
    await expect(centered).toBeHidden();
    await expect
      .poll(() =>
        window.evaluate(async () => {
          const result = await window.portalogia.getState();
          return result.ok ? result.data.contentState : null;
        }),
      )
      .toBe('focused');
  });
});

