// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { test, expect } from './fixtures';

// The settings wheel, right of the theme button, opens the Settings popup over the page: categories down the left,
// search above them, the open one on the right.

test.describe('settings popup', () => {
  test('the wheel sits right of the theme button and opens the popup; ×, Escape or the wheel close it; nothing else can be clicked meanwhile', async ({
    window,
  }) => {
    const wheel = window.getByRole('button', { name: 'Settings', exact: true });
    const theme = window.getByRole('button', { name: /Switch to (light|dark) theme/ });
    const [wheelBox, themeBox] = await Promise.all([wheel.boundingBox(), theme.boundingBox()]);
    expect(wheelBox!.x).toBeGreaterThan(themeBox!.x + themeBox!.width - 1);
    expect(Math.abs(wheelBox!.y - themeBox!.y)).toBeLessThan(2);

    const popup = window.getByRole('dialog', { name: 'Settings' });
    await wheel.click();
    await expect(popup).toBeVisible();
    await expect(popup.getByRole('heading', { name: 'Settings' })).toBeVisible();
    await expect(wheel).toHaveAttribute('aria-pressed', 'true');

    await popup.getByRole('button', { name: 'Close' }).click();
    await expect(popup).toHaveCount(0);
    await expect(wheel).toHaveAttribute('aria-pressed', 'false');

    await wheel.click();
    await expect(popup).toBeVisible();
    // It opens with the caret in its search box: the first Escape only takes it out, the second closes the popup.
    const search = popup.getByRole('searchbox', { name: 'Search settings' });
    await expect(search).toBeFocused();
    await window.keyboard.press('Escape');
    await expect(search).not.toBeFocused();
    await expect(popup).toBeVisible();
    await window.keyboard.press('Escape');
    await expect(popup).toHaveCount(0);

    await wheel.click();
    await expect(popup).toBeVisible();
    // It fills the page's frame: the tab area less the frame's margins.
    const [area, box] = await Promise.all([window.locator('.tab-content').boundingBox(), popup.boundingBox()]);
    expect(box!.width).toBeGreaterThan(area!.width * 0.9);
    expect(box!.y + box!.height).toBeLessThanOrEqual(area!.y + area!.height);
    // Every other button is off: a click outside, or on the theme button, changes nothing.
    await window.mouse.click(area!.x + 2, area!.y + 2);
    await expect(popup).toBeVisible();
    await expect(theme).toHaveCSS('pointer-events', 'none');
    await expect(wheel).toHaveCSS('pointer-events', 'auto');
    await wheel.click();
    await expect(popup).toHaveCount(0);
    await expect(theme).toHaveCSS('pointer-events', 'auto');
  });

  test('six categories; Up and Down move between them; the last one opens again', async ({ window }) => {
    const wheel = window.getByRole('button', { name: 'Settings', exact: true });
    const popup = window.getByRole('dialog', { name: 'Settings' });
    await wheel.click();
    const tabs = popup.getByRole('tab');
    await expect(tabs).toHaveText(['General', 'Security', 'Privacy', 'Color', 'Layout', 'Keybindings']);
    await expect(popup.getByRole('tab', { name: 'General' })).toHaveAttribute('aria-selected', 'true');

    await popup.getByRole('tab', { name: 'General' }).focus();
    await window.keyboard.press('ArrowDown');
    await window.keyboard.press('ArrowDown');
    await expect(popup.getByRole('tab', { name: 'Privacy' })).toHaveAttribute('aria-selected', 'true');
    await expect(popup.getByRole('tab', { name: 'Privacy' })).toBeFocused();
    await expect(popup.getByRole('tabpanel', { name: 'Privacy' })).toBeVisible();
    await window.keyboard.press('ArrowUp');
    await expect(popup.getByRole('tabpanel', { name: 'Security' })).toBeVisible();
    // Tab goes on into the open category.
    await window.keyboard.press('Tab');
    await expect(popup.getByRole('tabpanel')).toBeFocused();

    await window.keyboard.press('Escape');
    await expect(popup).toHaveCount(0);
    await wheel.click();
    await expect(popup.getByRole('tab', { name: 'Security' })).toHaveAttribute('aria-selected', 'true');
    // Put back for the other tests, which share the profile.
    await popup.getByRole('tab', { name: 'General' }).click();
    await window.keyboard.press('Escape');
  });

  test('search matches only the rows\' own labels, and Enter opens the first', async ({ window }) => {
    await window.getByRole('button', { name: 'Settings', exact: true }).click();
    const popup = window.getByRole('dialog', { name: 'Settings' });
    const search = popup.getByRole('searchbox', { name: 'Search settings' });
    await expect(search).toBeFocused();
    await search.fill('zoom');
    const results = popup.getByRole('list', { name: 'Matching settings' }).getByRole('button');
    // Actual Size is a zoom command, but its label doesn't say so; nor does Layout's toolbar row, which has a zoom button.
    await expect(results).toHaveText([
      /Zoom In\s*Keybindings/,
      /Zoom Out\s*Keybindings/,
      /Focus Zoom\s*Keybindings/,
    ]);
    await search.fill('nothing-matches-this');
    await expect(popup.getByText('No setting matches')).toBeVisible();
    await search.fill('zoom');
    await search.press('Enter');
    await expect(search).toHaveValue('');
    await expect(popup.getByRole('tabpanel', { name: 'Keybindings' })).toBeVisible();
    await expect(popup.getByRole('tab', { name: 'Keybindings' })).toHaveAttribute('aria-selected', 'true');
    await popup.getByRole('tab', { name: 'General' }).click();
    await window.keyboard.press('Escape');
  });

  test('Reset this category asks for RESET typed in; Escape there only empties the box', async ({ window }) => {
    await window.getByRole('button', { name: 'Settings', exact: true }).click();
    const popup = window.getByRole('dialog', { name: 'Settings' });
    // At the end of the category (General has a second, Reset all settings).
    const confirm = popup.locator('.settings-popup__reset').getByRole('textbox', { name: 'Type RESET to confirm' });
    await expect(confirm).toHaveAttribute('placeholder', 'RESET');
    // Only the letters that spell the word are kept; spelled out, it turns red.
    await confirm.pressSequentially('rexset');
    await expect(confirm).toHaveValue('RESET');
    await expect(confirm).toHaveClass(/clear-history__confirm--ready/);
    await confirm.press('Escape');
    await expect(confirm).toHaveValue('');
    await expect(popup).toBeVisible();
    await window.keyboard.press('Escape');
    await expect(popup).toHaveCount(0);
  });
});
