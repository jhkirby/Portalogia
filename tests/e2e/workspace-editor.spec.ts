// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import { test, expect, pressInChrome } from './fixtures';

test.describe('the workspace editor', () => {
  test('has R, G, B and hex boxes under the wheel, Use Primary, and no Cancel', async ({ electronApp, window }) => {
    // Ctrl+Shift+E: the active workspace's editor.
    await pressInChrome(electronApp, 'Control+Shift+E');
    const editor = window.getByRole('dialog', { name: 'Edit Workspace' });
    await expect(editor).toBeVisible();
    // The × (named Cancel) is the only way out without saving: no Cancel button beside Save.
    await expect(editor.getByRole('button', { name: 'Cancel' })).toHaveText('×');
    await expect(editor.getByText('Cancel', { exact: true })).toHaveCount(0);

    // Typing a hex fills in the channels.
    const hex = editor.getByRole('textbox', { name: 'Hex color' });
    await hex.fill('FF8000');
    await hex.press('Enter');
    await expect(editor.getByRole('textbox', { name: 'Red' })).toHaveValue('255');
    await expect(editor.getByRole('textbox', { name: 'Green' })).toHaveValue('128');
    await expect(editor.getByRole('textbox', { name: 'Blue' })).toHaveValue('0');

    // And a channel the hex.
    const blue = editor.getByRole('textbox', { name: 'Blue' });
    await blue.fill('64');
    await blue.press('Enter');
    await expect(hex).toHaveValue('FF8040');

    // Use Primary takes the app's accent.
    const accent = await window.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--color-accent-rgb').split(',').map(Number),
    );
    await editor.getByRole('button', { name: 'Use Primary' }).click();
    await expect(editor.getByRole('textbox', { name: 'Red' })).toHaveValue(String(accent[0]));
    await expect(editor.getByRole('textbox', { name: 'Green' })).toHaveValue(String(accent[1]));
    await expect(editor.getByRole('textbox', { name: 'Blue' })).toHaveValue(String(accent[2]));

    // The boxes sit under the wheel.
    const wheel = await editor.locator('.color-picker__wheel').boundingBox();
    const fields = await editor.locator('.color-fields').boundingBox();
    expect(wheel && fields && fields.y >= wheel.y + wheel.height - 1).toBe(true);
  });
});
