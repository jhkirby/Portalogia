// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-17

import { test, expect, emulateWindowFocus, openInActiveTab, pressInTab, pressInChrome, setTabState } from './fixtures';

test.describe('tabs', () => {
  test('the new-tab button opens another tab and focuses the address bar', async ({ window }) => {
    const tabs = window.getByRole('tablist', { name: 'Open tabs' }).getByRole('tab');
    await expect(tabs).toHaveCount(1);
    await emulateWindowFocus(window);

    await window.evaluate(() => window.portalogia.createTab());

    await expect(tabs).toHaveCount(2);
    await expect(window.getByLabel('Search the internet...')).toBeFocused();
  });

  test('closing a tab removes it and leaves the other active', async ({ window }) => {
    const tabs = window.getByRole('tablist', { name: 'Open tabs' }).getByRole('tab');
    await window.evaluate(() => window.portalogia.createTab());
    await expect(tabs).toHaveCount(2);

    // The close button only takes a click while its tab is hovered.
    await tabs.last().hover();
    await tabs.last().getByRole('button', { name: /Close/ }).click();

    await expect(tabs).toHaveCount(1);
  });

  test('closing the only tab in a workspace replaces it with a fresh home tab', async ({ window }) => {
    const tabs = window.getByRole('tablist', { name: 'Open tabs' }).getByRole('tab');
    await expect(tabs).toHaveCount(1);

    // The close button only takes a click while its tab is hovered.
    await tabs.first().hover();
    await tabs.first().getByRole('button', { name: /Close/ }).click();

    // Never zero tabs — TabManager.closeTab opens a fresh home tab instead.
    await expect(tabs).toHaveCount(1);
    await expect(window.getByLabel('Search the internet...')).toHaveValue('');
  });

  test('closing the only tab swaps it for the new one in place, with no shrink or grow; with two, it shrinks away', async ({
    window,
  }) => {
    const tabs = window.getByRole('tablist', { name: 'Open tabs' }).getByRole('tab');
    await expect(tabs).toHaveCount(1);
    // Records every class a tab in the strip takes on, from now on.
    const watchStrip = (): Promise<void> =>
      window.evaluate(() => {
        const seen: string[] = [];
        (window as unknown as { seenTabClasses: string[] }).seenTabClasses = seen;
        new MutationObserver(() => {
          document.querySelectorAll('.tab-bar__tab').forEach((tab) => seen.push(tab.className));
        }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
      });
    const seenAnimating = (): Promise<boolean> =>
      window.evaluate(() =>
        (window as unknown as { seenTabClasses: string[] }).seenTabClasses.some((name) =>
          /tab-bar__tab--(exiting|entering)/.test(name),
        ),
      );

    await watchStrip();
    // The close button only takes a click while its tab is hovered.
    await tabs.first().hover();
    await tabs.first().getByRole('button', { name: /Close/ }).click();
    await expect(tabs).toHaveCount(1);
    await window.waitForTimeout(500);
    expect(await seenAnimating()).toBe(false);
    await expect(window.locator('.tab-bar__tab')).toHaveCount(1);

    await window.evaluate(() => window.portalogia.createTab());
    await expect(tabs).toHaveCount(2);
    await window.waitForTimeout(500);
    await watchStrip();
    // The close button only takes a click while its tab is hovered.
    await tabs.last().hover();
    await tabs.last().getByRole('button', { name: /Close/ }).click();
    await expect(tabs).toHaveCount(1);
    await expect.poll(seenAnimating).toBe(true);
  });

  test('Ctrl+W closes only the tab, never the window, even with one tab left', async ({
    electronApp,
    window,
  }) => {
    const tabs = window.getByRole('tablist', { name: 'Open tabs' }).getByRole('tab');
    await expect(tabs).toHaveCount(1);
    const pageCountBefore = electronApp.windows().length;

    await window.keyboard.press('Control+w');

    await expect(tabs).toHaveCount(1);
    await expect(window.getByLabel('Search the internet...')).toHaveValue('');
    expect(window.isClosed()).toBe(false);
    expect(electronApp.windows()).toHaveLength(pageCountBefore);
  });

  test('Ctrl+W with focus on the sidebar (not tab content) never closes the window', async ({
    electronApp,
    window,
  }) => {
    // Regression test: focus here reaches the OS-level menu accelerator
    // directly, unlike tab content where TabManager's `before-input-event`
    // handler consumes the key first — that's exactly the path that used
    // to collide with the built-in `windowMenu` role's Close item.
    const tabs = window.getByRole('tablist', { name: 'Open tabs' }).getByRole('tab');
    await expect(tabs).toHaveCount(1);
    const pageCountBefore = electronApp.windows().length;

    await window.getByRole('tablist', { name: 'Workspaces' }).getByRole('tab').first().click();
    await window.keyboard.press('Control+w');

    await expect(tabs).toHaveCount(1);
    expect(window.isClosed()).toBe(false);
    expect(electronApp.windows()).toHaveLength(pageCountBefore);
  });

  test('navigating updates the tab title, the address bar, and back/forward state', async ({
    electronApp,
    window,
    server,
  }) => {
    const addressBar = window.getByLabel('Search the internet...');
    await addressBar.fill(server.url('/widgets'));
    await addressBar.press('Enter');

    const tabs = window.getByRole('tablist', { name: 'Open tabs' }).getByRole('tab');
    // The tab shows the site's domain (like the address bar's bubble), not the page title.
    await expect(tabs.first()).toContainText('localhost');
    await expect(addressBar).toHaveValue(server.url('/widgets'));
    await expect(window.getByRole('button', { name: 'Back' })).toBeEnabled();

    // Home is in the Page section, which works on an unfocused tab.
    await setTabState(electronApp, window, 'unfocused');
    await window.getByRole('button', { name: 'Home', exact: true }).click();
    await expect(addressBar).toHaveValue('');
  });
});

test.describe('picking a tab by number', () => {
  test('from the chrome, 1 to 9 pick that tab while it is unfocused (or has nothing loaded); not in a text box', async ({
    electronApp,
    window,
    server,
  }) => {
    const tabs = window.getByRole('tablist', { name: 'Open tabs' }).getByRole('tab');
    await emulateWindowFocus(window);
    await openInActiveTab(electronApp, window, server.url('/tall'));
    for (let count = 2; count <= 3; count += 1) {
      await window.evaluate(() => window.portalogia.createTab());
      await expect(tabs).toHaveCount(count);
    }
    const selected = (): Promise<number> =>
      tabs.evaluateAll((all) => all.findIndex((tab) => tab.getAttribute('aria-selected') === 'true'));
    const leaveTextBox = async (): Promise<void> => {
      await window.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await window.waitForTimeout(100);
    };
    await expect.poll(selected).toBe(2);

    // A new tab put the caret in the address bar, where the numbers are typed.
    await pressInChrome(electronApp, '2');
    await window.waitForTimeout(300);
    expect(await selected()).toBe(2);

    // The home page has nothing loaded, so no states: from the chrome, the numbers pick tabs.
    await leaveTextBox();
    await pressInChrome(electronApp, '2');
    await expect.poll(selected).toBe(1);
    await pressInChrome(electronApp, '1');
    await expect.poll(selected).toBe(0);

    // A page picked again starts unfocused: the numbers still work. Focused, they're not the app's.
    await leaveTextBox();
    await setTabState(electronApp, window, 'focused');
    await leaveTextBox();
    await pressInChrome(electronApp, '2');
    await window.waitForTimeout(300);
    expect(await selected()).toBe(0);
    await setTabState(electronApp, window, 'unfocused');
    await leaveTextBox();
    await pressInChrome(electronApp, '2');
    await expect.poll(selected).toBe(1);

    await pressInChrome(electronApp, '9');
    await window.waitForTimeout(300);
    expect(await selected()).toBe(1);
  });

  test('the F-keys no longer pick tabs', async ({ electronApp, window }) => {
    const tabs = window.getByRole('tablist', { name: 'Open tabs' }).getByRole('tab');
    await window.evaluate(() => window.portalogia.createTab());
    await expect(tabs).toHaveCount(2);
    await pressInTab(electronApp, 'portalogia://home', 'F1');
    await pressInChrome(electronApp, 'F1');
    await window.waitForTimeout(300);
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  });
});
