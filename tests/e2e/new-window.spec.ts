// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-17

import type { ElectronApplication, Page } from 'playwright';
import { test, expect } from './fixtures';

/** Each chrome window's page (not a tab's, nor a popup's). */
function chromeWindows(app: ElectronApplication): Page[] {
  return app.windows().filter((page) => !page.isClosed() && page.url().includes('index.html'));
}

/** The workspace a chrome window shows, and those it reports other windows show. */
function workspacesOf(page: Page): Promise<{ active: string; taken: readonly string[]; all: readonly string[] }> {
  return page.evaluate(async () => {
    const result = await window.portalogia.getState();
    if (!result.ok) {
      throw new Error('No state');
    }
    return {
      active: result.data.activeWorkspaceId,
      taken: result.data.takenWorkspaceIds,
      all: result.data.workspaces.map((workspace) => workspace.id),
    };
  });
}

/** The sidebar's workspace rows. */
function workspaceRows(page: Page) {
  return page.getByRole('tablist', { name: 'Workspaces' }).getByRole('tab');
}

/**
 * Presses a chord in one particular window's chrome — `pressInChrome` takes the first visible window, which is
 * ambiguous with two open.
 * @param app The launched app.
 * @param windowId The `BrowserWindow` to press it in.
 * @param keyCode Electron's key code (`Down`, `W`).
 */
async function pressCtrlIn(app: ElectronApplication, windowId: number, keyCode: string): Promise<void> {
  await app.evaluate(
    ({ BrowserWindow }, { id, code }) => {
      const win = BrowserWindow.fromId(id)!;
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: code, modifiers: ['control'] });
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: code, modifiers: ['control'] });
    },
    { id: windowId, code: keyCode },
  );
}

/** Whether the menu's "Open New Window" (and so Ctrl+Shift+O) is enabled. */
function openNewWindowMenuEnabled(app: ElectronApplication): Promise<boolean> {
  return app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('open-new-window')?.enabled ?? false);
}

/** The id of the one window open at the start of a test. */
function firstWindowId(app: ElectronApplication): Promise<number> {
  return app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.id);
}

test.describe('a window per workspace', () => {
  test('with no more workspaces than windows, "Open new window" is hidden and its menu item (and shortcut) off', async ({
    electronApp,
    window,
  }) => {
    await expect(workspaceRows(window)).toHaveCount(1);
    await expect(window.getByLabel('Open new window')).toHaveCount(0);
    await expect.poll(() => openNewWindowMenuEnabled(electronApp)).toBe(false);

    // A second workspace makes room for a second window.
    await window.getByRole('button', { name: 'New workspace' }).click();
    await expect(window.getByLabel('Open new window')).toBeVisible();
    await expect.poll(() => openNewWindowMenuEnabled(electronApp)).toBe(true);

    // Ctrl+Shift+O with both workspaces open in windows does nothing: still two windows.
    await window.getByLabel('Open new window').click();
    await expect.poll(() => chromeWindows(electronApp).length).toBe(2);
    await expect.poll(() => openNewWindowMenuEnabled(electronApp)).toBe(false);
    await expect(window.getByLabel('Open new window')).toHaveCount(0);
    await electronApp.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('open-new-window')?.click());
    await window.waitForTimeout(500);
    expect(chromeWindows(electronApp)).toHaveLength(2);
  });

  test('"Open new window" opens a window on a workspace no window shows, and each sees the other\'s as taken', async ({
    electronApp,
    window,
  }) => {
    await window.getByRole('button', { name: 'New workspace' }).click();
    await workspaceRows(window).nth(0).click();
    await expect(workspaceRows(window).nth(0)).toHaveAttribute('aria-selected', 'true');

    await window.getByLabel('Open new window').click();
    await expect.poll(() => chromeWindows(electronApp).length).toBe(2);
    const [first, second] = chromeWindows(electronApp);
    const firstState = await workspacesOf(first!);
    await expect.poll(async () => (await workspacesOf(second!)).active).toBe(firstState.all[1]);

    await expect.poll(async () => (await workspacesOf(first!)).taken).toEqual([firstState.all[1]]);
    await expect.poll(async () => (await workspacesOf(second!)).taken).toEqual([firstState.all[0]]);
    // Every workspace is open now: no room for a third window.
    await expect(first!.getByLabel('Open new window')).toHaveCount(0);
  });

  // Regression: the tooltip's overlay was taken off a window that was already gone. The error left its pop-up on screen,
  // with the whole app stuck behind it, and skipped the rest of the window's cleanup.
  test('a window closes cleanly while a tooltip is showing in it', async ({ electronApp, window }) => {
    await window.getByRole('button', { name: 'New workspace' }).click();
    await window.getByLabel('Open new window').click();
    await expect.poll(() => chromeWindows(electronApp).length).toBe(2);

    await window.getByRole('button', { name: 'Search tabs' }).hover();
    const windowWithTooltip = (): Promise<number | null> =>
      electronApp.evaluate(({ BrowserWindow }) => {
        const shows = (win: Electron.BrowserWindow): boolean =>
          win.contentView.children.some((view) =>
            (view as Electron.WebContentsView).webContents?.getURL().includes('tooltip.html'),
          );
        return BrowserWindow.getAllWindows().find(shows)?.id ?? null;
      });
    await expect.poll(windowWithTooltip).not.toBeNull();

    const id = (await windowWithTooltip())!;
    await electronApp.evaluate(({ BrowserWindow }, windowId) => BrowserWindow.fromId(windowId)!.close(), id);
    await expect
      .poll(() => electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length))
      .toBe(1);
  });

  test('a window cannot switch to a workspace another window shows, by click or by Ctrl+Down', async ({
    electronApp,
    window,
  }) => {
    const firstId = await firstWindowId(electronApp);
    await window.getByRole('button', { name: 'New workspace' }).click();
    await window.getByRole('button', { name: 'New workspace' }).click();
    await workspaceRows(window).nth(0).click();
    const { all } = await workspacesOf(window);

    // The new window takes the next free workspace after this one: the second.
    await window.getByLabel('Open new window').click();
    await expect.poll(() => chromeWindows(electronApp).length).toBe(2);
    const second = chromeWindows(electronApp).find((page) => page !== window)!;
    await expect.poll(async () => (await workspacesOf(second)).active).toBe(all[1]);

    // A click on the taken workspace leaves this window where it is.
    await workspaceRows(window).nth(1).click();
    await expect.poll(async () => (await workspacesOf(window)).active).toBe(all[0]);

    // Ctrl+Down steps past it, to the third.
    await pressCtrlIn(electronApp, firstId, 'Down');
    await expect.poll(async () => (await workspacesOf(window)).active).toBe(all[2]);
  });

  test('"Open new window" sits in the window controls, just right of minimize', async ({ window }) => {
    await window.getByRole('button', { name: 'New workspace' }).click();
    await expect(window.getByLabel('Open new window')).toBeVisible();
    const labels = await window
      .locator('.window-controls button')
      .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')));
    expect(labels.slice(0, 2)).toEqual(['Minimize', 'Open new window']);
  });

  test("another window's workspace is italic, has no remove button, and its tabs are not in tab search", async ({
    electronApp,
    window,
  }) => {
    await window.getByRole('button', { name: 'New workspace' }).click();
    await workspaceRows(window).nth(0).click();
    await window.getByLabel('Open new window').click();
    await expect.poll(() => chromeWindows(electronApp).length).toBe(2);

    // The second workspace is the other window's.
    const taken = workspaceRows(window).nth(1);
    await expect(taken).toHaveClass(/workspace-bar__pill--taken/);
    await expect(workspaceRows(window).nth(0)).not.toHaveClass(/workspace-bar__pill--taken/);
    await expect(taken.locator('.workspace-bar__name')).toHaveCSS('font-style', 'italic');
    await taken.hover();
    await expect(taken.getByRole('button', { name: /^Remove / })).toHaveCount(0);

    // Tab search lists this window's workspace's tab only: the other's home tab is out of reach.
    await window.getByRole('button', { name: 'Search tabs' }).click();
    const results = window.getByRole('listbox', { name: 'Open tabs' }).getByRole('option');
    await expect(results).toHaveCount(1);
  });

  test('closing a window frees its workspace', async ({ electronApp, window }) => {
    const firstId = await firstWindowId(electronApp);
    await window.getByRole('button', { name: 'New workspace' }).click();
    await window.getByLabel('Open new window').click();
    await expect.poll(() => chromeWindows(electronApp).length).toBe(2);
    await expect.poll(async () => (await workspacesOf(window)).taken.length).toBe(1);

    await electronApp.evaluate(({ BrowserWindow }, id) => {
      BrowserWindow.getAllWindows()
        .find((win) => win.id !== id)!
        .close();
    }, firstId);

    await expect.poll(async () => (await workspacesOf(window)).taken).toEqual([]);
    await expect(window.getByLabel('Open new window')).toBeVisible();
  });
});
