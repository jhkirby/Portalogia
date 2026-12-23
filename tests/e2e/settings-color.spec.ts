// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-23

import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// Settings → Color: a picked (or new) theme is the one in use at once, a theme is deleted with DELETE typed in, a light
// background can't go below 85% lightness, the app starts dark, and the toolbar keeps its light/dark button but no
// accent picker.

async function openColor(window: Page) {
  await window.getByRole('button', { name: 'Settings', exact: true }).click();
  const popup = window.getByRole('dialog', { name: 'Settings' });
  await popup.getByRole('tab', { name: 'Color' }).click();
  return popup;
}

/** The accent the chrome is drawn with, as `r, g, b`. */
function accentOf(window: Page): Promise<string> {
  return window.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--color-accent-rgb').trim(),
  );
}

/** Types a hex colour into the open swatch editor. */
async function typeHex(popup: ReturnType<Page['getByRole']>, hex: string) {
  const field = popup.getByRole('textbox', { name: 'Hex color' });
  await field.fill(hex);
  await field.press('Enter');
}

test.describe('settings: color', () => {
  test('a new theme is in use at once; picking a tile switches; DELETE removes it', async ({ window }) => {
    const before = await accentOf(window);
    expect(before).toBe('26, 115, 232');
    const popup = await openColor(window);
    await expect(popup.getByRole('button', { name: 'Use This Theme' })).toHaveCount(0);
    await expect(popup.getByRole('button', { name: 'Duplicate' })).toHaveCount(0);

    await popup.getByRole('button', { name: 'New Theme' }).click();
    await expect(popup.getByRole('option', { name: /Theme 1/ })).toHaveAttribute('aria-selected', 'true');
    await expect(popup.getByRole('option', { name: /Theme 1/ })).toContainText('In Use');
    await popup.getByRole('button', { name: /^Primary:/ }).click();
    await typeHex(popup, 'cc3366');
    await expect.poll(() => accentOf(window)).toBe('204, 51, 102');

    // Back to the built-in theme with a click, and to Theme 1 again.
    await popup.getByRole('option', { name: /^Portalogia/ }).click();
    await expect.poll(() => accentOf(window)).toBe(before);
    await popup.getByRole('option', { name: /Theme 1/ }).click();
    await expect.poll(() => accentOf(window)).toBe('204, 51, 102');

    // Deleted with DELETE typed in: the built-in theme is in use again.
    const confirm = popup.getByRole('textbox', { name: 'Type DELETE to confirm' });
    await confirm.fill('DELETE');
    await confirm.press('Enter');
    await expect(popup.getByRole('option', { name: /Theme 1/ })).toHaveCount(0);
    await expect.poll(() => accentOf(window)).toBe(before);
  });

  test('a light background stops at 85% lightness, a dark one at 20%', async ({ window }) => {
    const popup = await openColor(window);
    await popup.getByRole('button', { name: 'New Theme' }).click();

    await popup.getByRole('button', { name: /^Light Background:/ }).click();
    await typeHex(popup, '336699');
    const light = await window.evaluate(async () => {
      const settings = await window.portalogia.getSettings();
      return settings.color.themes.at(-1)?.light;
    });
    expect(light).toBeTruthy();
    const lightness = light ? (Math.max(light.r, light.g, light.b) + Math.min(light.r, light.g, light.b)) / 2 / 255 : 0;
    expect(Math.round(lightness * 100)).toBe(85);
    // Still a blue.
    expect(light && light.b > light.r).toBe(true);

    await popup.getByRole('button', { name: /^Dark Background:/ }).click();
    await typeHex(popup, 'ffffff');
    await expect(popup.getByRole('button', { name: /^Dark Background:/ })).toContainText('#333333');
  });

  test('the app starts dark, with no Windows choice; the light/dark button still switches', async ({ window }) => {
    await expect(window.getByRole('button', { name: /accent/i })).toHaveCount(0);
    await expect.poll(() => window.evaluate(() => document.documentElement.dataset['theme'])).toBe('dark');
    const before = await window.evaluate(() => document.documentElement.dataset['theme']);
    const toggle = window.getByRole('button', { name: /^Switch to (light|dark) theme$/ });
    await toggle.click();
    await expect.poll(() => window.evaluate(() => document.documentElement.dataset['theme'])).not.toBe(before);
    // The choice is the Color category's.
    const popup = await openColor(window);
    const shown = await window.evaluate(() => document.documentElement.dataset['theme']);
    await expect(popup.getByRole('radio', { name: shown === 'dark' ? 'Dark' : 'Light', exact: true })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(popup.getByRole('radio', { name: 'Windows' })).toHaveCount(0);
  });
});
