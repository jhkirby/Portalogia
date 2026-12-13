// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-12

import type { ElectronApplication, Locator, Page } from '@playwright/test';
import { test, expect, openInActiveTab, pressInChrome, setTabState } from './fixtures';

/** The Element Selector's row in the Tools sidebar. */
function selectorButton(window: Page): Locator {
  return window.getByRole('complementary', { name: 'Tools' }).getByRole('button', { name: /Element Selector/ });
}

/** The overlay's host in the page, which names what's hovered and picked. */
function overlay(page: Page): Locator {
  return page.locator('#portalogia-element-selector');
}

/** Moves the pointer onto the middle of an element, as a person would before clicking it. */
async function hoverOver(page: Page, selector: string): Promise<{ x: number; y: number }> {
  const box = (await page.locator(selector).boundingBox())!;
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(point.x - 5, point.y - 5);
  await page.mouse.move(point.x, point.y);
  return point;
}

/**
 * Runs a function on the Element Selector's overlay, inside its closed shadow root, which Playwright can't look into:
 * main reaches it through the page's own debugger (the DevTools protocol can see closed shadow roots).
 * @param app The app.
 * @param page The web page.
 * @param body The function's body; `this` is the shadow root and `arg` its argument. What it returns comes back.
 * @param arg Its argument.
 */
async function inOverlay<T>(app: ElectronApplication, page: Page, body: string, arg: unknown = null): Promise<T> {
  return app.evaluate(
    async ({ webContents }, { url, body, arg }) => {
      const contents = webContents.getAllWebContents().find((candidate) => candidate.getURL() === url)!;
      const debug = contents.debugger;
      if (!debug.isAttached()) {
        debug.attach('1.3');
      }
      interface Node {
        nodeId: number;
        attributes?: string[];
        children?: Node[];
        shadowRoots?: Node[];
      }
      const { root } = (await debug.sendCommand('DOM.getDocument', { depth: -1, pierce: true })) as { root: Node };
      const find = (node: Node): Node | null => {
        const attributes = node.attributes ?? [];
        if (attributes[attributes.indexOf('id') + 1] === 'portalogia-element-selector' && attributes.includes('id')) {
          return node.shadowRoots?.[0] ?? null;
        }
        for (const child of node.children ?? []) {
          const found = find(child);
          if (found) {
            return found;
          }
        }
        return null;
      };
      const shadow = find(root)!;
      const { object } = (await debug.sendCommand('DOM.resolveNode', { nodeId: shadow.nodeId })) as {
        object: { objectId: string };
      };
      const result = (await debug.sendCommand('Runtime.callFunctionOn', {
        objectId: object.objectId,
        functionDeclaration: `function (arg) { ${body} }`,
        arguments: [{ value: arg }],
        returnByValue: true,
        awaitPromise: true,
      })) as { result: { value: unknown } };
      return result.result.value;
    },
    { url: page.url(), body, arg },
  ) as Promise<T>;
}

/** Presses one of the picked element's toolbar buttons, by its label. */
function pressToolbar(app: ElectronApplication, page: Page, label: string): Promise<void> {
  return inOverlay(app, page, 'this.querySelector(`.toolbar button[aria-label="${arg}"]`).click();', label);
}

/** Types a value into one of the style panel's fields, by its label, and finishes it as leaving the field does. */
function setPanelField(app: ElectronApplication, page: Page, label: string, value: string): Promise<void> {
  return inOverlay(
    app,
    page,
    'const field = this.querySelector(`.panel [aria-label="${arg.label}"]`); field.value = arg.value;' +
      'field.dispatchEvent(new Event("input", { bubbles: true })); field.dispatchEvent(new Event("change", { bubbles: true }));',
    { label, value },
  );
}

/** The middle of an element in the overlay, by selector, in the page's coordinates. */
async function overlayPoint(app: ElectronApplication, page: Page, selector: string): Promise<{ x: number; y: number }> {
  return inOverlay(
    app,
    page,
    'const r = this.querySelector(arg).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };',
    selector,
  );
}

/** Opens one of the style panel's dropdowns, by its label, and picks a choice from its list, with the real mouse. */
async function chooseInPanel(app: ElectronApplication, page: Page, label: string, choice: string): Promise<void> {
  const button = await overlayPoint(app, page, `.panel .dropdown[aria-label="${label}"]`);
  await page.mouse.click(button.x, button.y);
  const index = await inOverlay<number>(
    app,
    page,
    'return [...this.querySelectorAll(`.menu[aria-label="${arg.label}"] [role="option"]`)]' +
      '.findIndex((item) => item.textContent.endsWith(arg.choice));',
    { label, choice },
  );
  const option = await overlayPoint(app, page, `.menu [role="option"]:nth-child(${index + 1})`);
  await page.mouse.click(option.x, option.y);
}

/** Picks an element with the Element Selector, which must be on. */
async function pick(page: Page, selector: string): Promise<void> {
  const point = await hoverOver(page, selector);
  await page.mouse.click(point.x, point.y);
  await expect(overlay(page)).toHaveAttribute('data-picked', new RegExp(`^${selector.replace('#', '[a-z0-9]+#')} `));
}

test.describe('the Element Selector', () => {
  test('is only for the editing state', async ({ electronApp, window, server }) => {
    await openInActiveTab(electronApp, window, server.url('/elements'));
    await setTabState(electronApp, window, 'focused');
    await expect(selectorButton(window)).toBeDisabled();
    await setTabState(electronApp, window, 'editing');
    await expect(selectorButton(window)).toBeEnabled();
    await expect(selectorButton(window)).toHaveAttribute('aria-pressed', 'false');
  });

  test('lights what the pointer is over, and a click picks one element at a time without the page seeing it', async ({
    electronApp,
    window,
    server,
  }) => {
    const page = await openInActiveTab(electronApp, window, server.url('/elements'));
    await setTabState(electronApp, window, 'editing');
    await selectorButton(window).click();
    await expect(selectorButton(window)).toHaveAttribute('aria-pressed', 'true');
    await expect(overlay(page)).toHaveAttribute('data-active', 'true');

    await hoverOver(page, '#title');
    await expect(overlay(page)).toHaveAttribute('data-hovered', /^h2#title /);
    await expect(overlay(page)).not.toHaveAttribute('data-picked', /./);

    // A link picked is not followed, and the page never hears the click.
    const link = await hoverOver(page, '#link');
    await page.mouse.click(link.x, link.y);
    await expect(overlay(page)).toHaveAttribute('data-picked', /^a#link /);
    await page.waitForTimeout(300);
    expect(page.url()).toContain('/elements');
    expect(await page.evaluate(() => (window as unknown as { clicks: number }).clicks)).toBe(0);

    // Another pick takes its place: only one at a time.
    const button = await hoverOver(page, '#press');
    await page.mouse.click(button.x, button.y);
    await expect(overlay(page)).toHaveAttribute('data-picked', /^button#press /);

    // The page's own cursor gives way to the picking one.
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('title')!).cursor)).toContain('data:image/svg+xml');
  });

  test('Escape turns it off and lets go of the pick; Ctrl+Shift+Y turns it on and off', async ({
    electronApp,
    window,
    server,
  }) => {
    const page = await openInActiveTab(electronApp, window, server.url('/elements'));
    await setTabState(electronApp, window, 'editing');
    await pressInChrome(electronApp, 'Control+Shift+Y');
    await expect(selectorButton(window)).toHaveAttribute('aria-pressed', 'true');
    const title = await hoverOver(page, '#title');
    await page.mouse.click(title.x, title.y);
    await expect(overlay(page)).toHaveAttribute('data-picked', /^h2#title /);

    await pressInChrome(electronApp, 'Escape');
    await expect(selectorButton(window)).toHaveAttribute('aria-pressed', 'false');
    await expect(overlay(page)).not.toHaveAttribute('data-active', /./);
    await expect(overlay(page)).not.toHaveAttribute('data-picked', /./);
    // Off, a click is the page's again.
    await page.mouse.click(title.x, title.y);
    await expect.poll(() => page.evaluate(() => (window as unknown as { clicks: number }).clicks)).toBe(1);

    await pressInChrome(electronApp, 'Control+Shift+Y');
    await expect(selectorButton(window)).toHaveAttribute('aria-pressed', 'true');
    await pressInChrome(electronApp, 'Control+Shift+Y');
    await expect(selectorButton(window)).toHaveAttribute('aria-pressed', 'false');
  });

  test('another tool turning on turns it off', async ({ electronApp, window, server }) => {
    await openInActiveTab(electronApp, window, server.url('/elements'));
    await setTabState(electronApp, window, 'editing');
    await selectorButton(window).click();
    await expect(selectorButton(window)).toHaveAttribute('aria-pressed', 'true');
    await window
      .getByRole('complementary', { name: 'Tools' })
      .getByRole('button', { name: /highlighter/i })
      .click();
    await expect(selectorButton(window)).toHaveAttribute('aria-pressed', 'false');
  });
});

test.describe('the picked element’s toolbar', () => {
  test('Delete hides it; Ctrl+Z and Ctrl+Y undo and redo that; it stays deleted when the page reloads', async ({
    electronApp,
    window,
    server,
  }) => {
    const page = await openInActiveTab(electronApp, window, server.url('/elements'));
    await setTabState(electronApp, window, 'editing');
    await pressInChrome(electronApp, 'Control+Shift+Y');
    await pick(page, '#title');
    await pressToolbar(electronApp, page, 'Delete the element');
    await expect(page.locator('#title')).toBeHidden();
    await expect(overlay(page)).not.toHaveAttribute('data-picked', /./);

    await pressInChrome(electronApp, 'Control+Z');
    await expect(page.locator('#title')).toBeVisible();
    await pressInChrome(electronApp, 'Control+Y');
    await expect(page.locator('#title')).toBeHidden();

    await page.reload();
    await expect(page.locator('#link')).toBeVisible();
    await expect(page.locator('#title')).toBeHidden();
  });

  test('Edit Text changes the text where it is, kept on Enter and across a reload; Ctrl+Z puts it back', async ({
    electronApp,
    window,
    server,
  }) => {
    const page = await openInActiveTab(electronApp, window, server.url('/elements'));
    await setTabState(electronApp, window, 'editing');
    await pressInChrome(electronApp, 'Control+Shift+Y');
    await pick(page, '#title');
    await pressToolbar(electronApp, page, 'Edit the element’s text');
    await expect(overlay(page)).toHaveAttribute('data-editing', 'true');
    // All of the text is selected: typing replaces it.
    await page.keyboard.type('Renamed card');
    await page.keyboard.press('Enter');
    await expect(overlay(page)).not.toHaveAttribute('data-editing', /./);
    await expect(page.locator('#title')).toHaveText('Renamed card');

    await page.reload();
    await expect(page.locator('#title')).toHaveText('Renamed card');

    // The undo history is the page's: a reload starts a new one, so this edit is undone from a fresh one.
    await pick(page, '#title');
    await pressToolbar(electronApp, page, 'Edit the element’s text');
    await page.keyboard.type('Third name');
    await page.keyboard.press('Enter');
    await expect(page.locator('#title')).toHaveText('Third name');
    await pressInChrome(electronApp, 'Control+Z');
    await expect(page.locator('#title')).toHaveText('Renamed card');
  });

  test('Edit Text is off for an element with other elements inside', async ({ electronApp, window, server }) => {
    const page = await openInActiveTab(electronApp, window, server.url('/elements'));
    await setTabState(electronApp, window, 'editing');
    await pressInChrome(electronApp, 'Control+Shift+Y');
    // The card's padding, clear of the heading, link and button inside it.
    const card = (await page.locator('#card').boundingBox())!;
    await page.mouse.move(card.x + 6, card.y + card.height - 6);
    await page.mouse.click(card.x + 6, card.y + card.height - 6);
    await expect(overlay(page)).toHaveAttribute('data-picked', /^div#card/);
    expect(
      await inOverlay<boolean>(electronApp, page, 'return this.querySelector(`.toolbar button[aria-label^="Edit"], .toolbar button[title^="Only"]`).disabled;'),
    ).toBe(true);
  });

  test('Style opens the panel; each change shows on the page, is one undo step, and stays across a reload', async ({
    electronApp,
    window,
    server,
  }) => {
    const page = await openInActiveTab(electronApp, window, server.url('/elements'));
    await setTabState(electronApp, window, 'editing');
    await pressInChrome(electronApp, 'Control+Shift+Y');
    await pick(page, '#title');
    await pressToolbar(electronApp, page, 'Change the element’s styles');
    await expect(overlay(page)).toHaveAttribute('data-panel', 'true');
    // The panel shows what the page gives the element before anything is changed.
    const shownSize = await inOverlay<string>(electronApp, page, 'return this.querySelector(`.panel [aria-label="Size"]`).value;');
    expect(shownSize).toBe(await page.evaluate(() => getComputedStyle(document.getElementById('title')!).fontSize));

    const style = (property: string): Promise<string> =>
      page.evaluate((name) => getComputedStyle(document.getElementById('title')!).getPropertyValue(name), property);
    await setPanelField(electronApp, page, 'Size', '40px');
    await expect.poll(() => style('font-size')).toBe('40px');
    await setPanelField(electronApp, page, 'Color', 'rgb(200, 30, 30)');
    await expect.poll(() => style('color')).toBe('rgb(200, 30, 30)');
    await setPanelField(electronApp, page, 'margin left', '120px');
    await expect.poll(() => style('margin-left')).toBe('120px');

    await page.reload();
    await expect.poll(() => style('font-size')).toBe('40px');
    await expect.poll(() => style('color')).toBe('rgb(200, 30, 30)');
    await expect.poll(() => style('margin-left')).toBe('120px');

    // A fresh history after the reload: two more changes, undone one at a time.
    await pick(page, '#title');
    await pressToolbar(electronApp, page, 'Change the element’s styles');
    await setPanelField(electronApp, page, 'Size', '12px');
    await chooseInPanel(electronApp, page, 'Weight', '300');
    await expect.poll(() => style('font-weight')).toBe('300');
    await pressInChrome(electronApp, 'Control+Z');
    await expect.poll(() => style('font-weight')).not.toBe('300');
    await expect.poll(() => style('font-size')).toBe('12px');
    await pressInChrome(electronApp, 'Control+Z');
    await expect.poll(() => style('font-size')).toBe('40px');
  });

  test('a colour picker stays open, and a drag in it colours the element, kept as one step when let go', async ({
    electronApp,
    window,
    server,
  }) => {
    const page = await openInActiveTab(electronApp, window, server.url('/elements'));
    await setTabState(electronApp, window, 'editing');
    await pressInChrome(electronApp, 'Control+Shift+Y');
    await pick(page, '#title');
    await pressToolbar(electronApp, page, 'Change the element’s styles');
    await inOverlay(electronApp, page, 'this.querySelector(`.panel [aria-label="Color picker"]`).click();');
    // The app takes the keyboard back a moment after a press that isn't in a text box; the picker must outlast that.
    await page.waitForTimeout(800);
    const square = await inOverlay<{ x: number; y: number; width: number; height: number } | null>(
      electronApp,
      page,
      'const area = this.querySelector(".picker__square"); if (!area) return null;' +
        'const r = area.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height };',
    );
    expect(square).not.toBeNull();

    const before = await page.evaluate(() => getComputedStyle(document.getElementById('title')!).color);
    // Into the square's bright, saturated top-right corner: a vivid colour, nothing like the heading's dark text.
    await page.mouse.move(square!.x + 10, square!.y + square!.height - 10);
    await page.mouse.down();
    await page.mouse.move(square!.x + square!.width - 4, square!.y + 4, { steps: 5 });
    await page.mouse.up();
    const after = await page.evaluate(() => getComputedStyle(document.getElementById('title')!).color);
    expect(after).not.toBe(before);
    // Near the corner, not on it: nearly full red, the other two channels nearly none.
    expect(after).toMatch(/^rgb\(2[34]\d, \d{1,2}, \d{1,2}\)$|^rgb\(25[0-5], \d{1,2}, \d{1,2}\)$/);
    // Still open after the drag, for another go.
    expect(await inOverlay<boolean>(electronApp, page, 'return this.querySelector(".picker") !== null;')).toBe(true);

    await page.reload();
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.getElementById('title')!).color)).toBe(after);
  });
});
