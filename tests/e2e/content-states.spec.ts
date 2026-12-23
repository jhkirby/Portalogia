// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-11

import type { Page } from 'playwright';
import { test, expect, openInActiveTab, pressInChrome, pressInTab, setTabState } from './fixtures';

/** The state main reports for the active tab. */
function contentState(window: Page): Promise<string> {
  return window.evaluate(async () => {
    const result = await window.portalogia.getState();
    return result.ok ? result.data.contentState : 'none';
  });
}

/** The badge at the right of the web page's stat bar. */
function badge(window: Page) {
  return window.locator('.content-state-badge__bubble');
}

test.describe('a tab’s content states', () => {
  test('a new tab starts focused; Shift+Escape unfocuses it, Escape focuses it again', async ({
    electronApp,
    window,
    server,
  }) => {
    await openInActiveTab(electronApp, window, server.url('/tall'));
    await expect.poll(() => contentState(window)).toBe('focused');
    await expect(badge(window)).toHaveText('Focused');

    await pressInTab(electronApp, '/tall', 'Shift+Escape');
    await expect.poll(() => contentState(window)).toBe('unfocused');
    await expect(badge(window)).toHaveText('Unfocused');
    // The page is a still in its place, not blurred.
    await expect(window.locator('.unfocus-cover')).toBeVisible();
    await expect(window.locator('.unfocus-cover__picture')).toHaveCount(1);

    await pressInChrome(electronApp, 'Escape');
    await expect.poll(() => contentState(window)).toBe('focused');
    await expect(window.locator('.unfocus-cover')).toBeHidden();
  });

  test('unfocused, Shift+Escape edits the tab: its frame shows white, and Shift+Escape unfocuses it again', async ({
    electronApp,
    window,
    server,
  }) => {
    await openInActiveTab(electronApp, window, server.url('/tall'));
    await setTabState(electronApp, window, 'editing');
    await expect(badge(window)).toHaveText('Editing');
    await expect(window.locator('.tab-content__frame--editing')).toHaveCount(1);

    await pressInTab(electronApp, '/tall', 'Shift+Escape');
    await expect.poll(() => contentState(window)).toBe('unfocused');
    await expect(window.locator('.tab-content__frame--editing')).toHaveCount(0);
  });

  test('a left click on the unfocused page focuses it, a right click edits it', async ({ electronApp, window, server }) => {
    await openInActiveTab(electronApp, window, server.url('/tall'));
    await setTabState(electronApp, window, 'unfocused');
    await window.locator('.unfocus-cover').click();
    await expect.poll(() => contentState(window)).toBe('focused');

    await setTabState(electronApp, window, 'unfocused');
    await window.locator('.unfocus-cover').click({ button: 'right' });
    await expect.poll(() => contentState(window)).toBe('editing');
  });

  test('a tab with nothing loaded has no states: no badge, no still; loading a page gives it them, focused', async ({
    electronApp,
    window,
    server,
  }) => {
    // The home page.
    const hasStates = (): Promise<boolean> =>
      window.evaluate(async () => {
        const result = await window.portalogia.getState();
        return result.ok && result.data.contentHasStates;
      });
    await expect.poll(hasStates).toBe(false);
    await expect(badge(window)).toHaveCount(0);
    await pressInChrome(electronApp, 'Shift+Escape');
    await window.waitForTimeout(300);
    await expect(window.locator('.unfocus-cover')).toBeHidden();
    await expect(badge(window)).toHaveCount(0);

    await openInActiveTab(electronApp, window, server.url('/tall'));
    await expect.poll(hasStates).toBe(true);
    await expect.poll(() => contentState(window)).toBe('focused');
    await expect(badge(window)).toHaveText('Focused');
  });

  test('a tab selected again starts unfocused', async ({ electronApp, window, server }) => {
    await openInActiveTab(electronApp, window, server.url('/tall'));
    await window.evaluate(() => window.portalogia.createTab());
    await expect.poll(() => contentState(window)).toBe('focused');
    const tabs = window.getByRole('tablist', { name: 'Open tabs' }).getByRole('tab');
    await tabs.first().click();
    await expect.poll(() => contentState(window)).toBe('unfocused');
  });

  test('the tools follow the state: annotating only while editing, Pan and Select unless unfocused, Page only unfocused', async ({
    electronApp,
    window,
    server,
  }) => {
    await openInActiveTab(electronApp, window, server.url('/tall'));
    const tools = window.getByRole('complementary', { name: 'Tools' });
    const laser = tools.getByRole('button', { name: 'Turn on laser pointer' });
    const pen = tools.getByRole('button', { name: 'Turn on pen' });
    const pan = tools.getByRole('button', { name: /^Pan/ });
    const open = tools.getByRole('button', { name: 'Open', exact: true });

    // Focused.
    await expect(laser).toBeDisabled();
    await expect(pen).toBeDisabled();
    await expect(pan).toBeEnabled();
    await expect(open).toBeDisabled();

    await setTabState(electronApp, window, 'unfocused');
    await expect(laser).toBeDisabled();
    await expect(pan).toBeDisabled();
    await expect(open).toBeEnabled();

    await setTabState(electronApp, window, 'editing');
    await expect(laser).toBeEnabled();
    await expect(pen).toBeEnabled();
    await expect(pan).toBeEnabled();
    await expect(open).toBeDisabled();

    // Leaving editing turns the tools off.
    await pen.click();
    await expect(tools.getByRole('button', { name: 'Turn off pen' })).toHaveAttribute('aria-pressed', 'true');
    await pressInChrome(electronApp, 'Shift+Escape');
    await expect.poll(() => contentState(window)).toBe('unfocused');
    await expect(pen).toHaveAttribute('aria-pressed', 'false');
  });

  test('focused, Ctrl+Left and Ctrl+Right are the page’s; unfocused they switch tabs', async ({
    electronApp,
    window,
    server,
  }) => {
    await window.evaluate(() => window.portalogia.createTab());
    await openInActiveTab(electronApp, window, server.url('/tall'));
    const tabs = window.getByRole('tablist', { name: 'Open tabs' }).getByRole('tab');
    await expect(tabs).toHaveCount(2);
    await expect.poll(() => contentState(window)).toBe('focused');
    // The keyboard in the chrome, out of any text box (which keeps Ctrl+Left for the caret), the tab still focused.
    const leaveTextBox = (): Promise<void> => window.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await leaveTextBox();
    await window.waitForTimeout(100);
    await pressInChrome(electronApp, 'Control+ArrowLeft');
    await window.waitForTimeout(300);
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');

    await setTabState(electronApp, window, 'unfocused');
    await leaveTextBox();
    await window.waitForTimeout(100);
    await pressInChrome(electronApp, 'Control+ArrowLeft');
    await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');
  });

  test('submitting the address bar focuses the tab, from unfocused or editing', async ({ electronApp, window, server }) => {
    await openInActiveTab(electronApp, window, server.url('/tall'));
    const addressBar = window.getByLabel('Search the internet...');

    await setTabState(electronApp, window, 'unfocused');
    await addressBar.fill(server.url('/editor'));
    await addressBar.press('Enter');
    await expect.poll(() => contentState(window)).toBe('focused');

    await setTabState(electronApp, window, 'editing');
    await addressBar.fill(server.url('/tall'));
    await addressBar.press('Enter');
    await expect.poll(() => contentState(window)).toBe('focused');
  });

  test('focused, the frame stays lit in the accent after a click on the chrome takes the keyboard', async ({
    electronApp,
    window,
    server,
  }) => {
    await openInActiveTab(electronApp, window, server.url('/tall'));
    await expect.poll(() => contentState(window)).toBe('focused');
    await expect(window.locator('.tab-content__frame--focused')).toHaveCount(1);

    // The address bar takes the keyboard from the page; the state, and so the frame, stays focused.
    await window.getByLabel('Search the internet...').click();
    await expect.poll(() => contentState(window)).toBe('focused');
    await expect(window.locator('.tab-content__frame--focused')).toHaveCount(1);

    // Unfocused, it goes dark.
    await setTabState(electronApp, window, 'unfocused');
    await expect(window.locator('.tab-content__frame--focused')).toHaveCount(0);
  });
});
