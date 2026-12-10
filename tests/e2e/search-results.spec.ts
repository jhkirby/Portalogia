// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import { mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { test as base, E2E_MAIN, e2eEnv, expect, findTabPage } from './fixtures';

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

// Every response here is made up (example.com addresses, invented titles): no real Brave response is ever stored.

const webPage = (page: number, count: number, more: boolean) => ({
  query: { more_results_available: more },
  web: {
    results: Array.from({ length: count }, (_, n) => ({
      title: `Result ${page}-${n}${n === 3 ? ' Kittens' : ''}`,
      url: `https://site${n}.example.com/page${page}`,
    })),
  },
});

const images = (count: number) => ({
  results: Array.from({ length: count }, (_, n) => ({
    title: `Picture ${n}`,
    url: `https://pictures.example.com/${n}`,
    thumbnail: { src: `https://thumbs.example.com/${n}.jpg` },
    properties: {
      url: `https://img.example.com/${n}.${n % 2 === 0 ? 'png' : 'jpg'}`,
      width: n % 3 === 0 ? 2000 : 400,
      height: 300,
    },
  })),
});

const videos = (count: number) => ({
  results: Array.from({ length: count }, (_, n) => ({
    title: `Clip ${n}`,
    url: `https://videos.example.com/watch/${n}`,
    thumbnail: { src: `https://thumbs.example.com/v${n}.jpg` },
  })),
});

/** The app launched with Brave answered from a temp folder of hand-written responses. */
const test = base.extend<{ searchFixture: string }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixture signature requires the destructure even with no dependencies.
  searchFixture: async ({}, use) => {
    const dir = mkdtempSync(join(tmpdir(), 'portalogia-search-'));
    writeFileSync(join(dir, 'web-p0.json'), JSON.stringify(webPage(0, 20, true)));
    writeFileSync(join(dir, 'web-p1.json'), JSON.stringify(webPage(1, 20, false)));
    writeFileSync(join(dir, 'images-p0.json'), JSON.stringify(images(60)));
    writeFileSync(join(dir, 'videos-p0.json'), JSON.stringify(videos(6)));
    writeFileSync(join(dir, 'headers.json'), JSON.stringify({ 'x-ratelimit-limit': '1, 1000', 'x-ratelimit-remaining': '0, 900', 'x-ratelimit-reset': '1, 86400' }));
    await use(dir);
    rmSync(dir, { recursive: true, force: true });
  },
  electronApp: async ({ searchFixture }, use) => {
    const userDataDir = mkdtempSync(join(tmpdir(), 'portalogia-e2e-'));
    const app = await electron.launch({
      args: [join(ROOT_DIR, E2E_MAIN), `--user-data-dir=${userDataDir}`],
      cwd: ROOT_DIR,
      env: e2eEnv({ PORTALOGIA_TEST_SEARCH_FIXTURE: searchFixture }),
    });
    await use(app);
    await app.close();
    rmSync(userDataDir, { recursive: true, force: true });
  },
});

/** The requests the fake Brave answered, one line each: `<category> <page> <params>`. */
function requests(folder: string): string[] {
  const log = join(folder, 'requests.log');
  return existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean) : [];
}

/** Switches the address bar to Search mode and searches; returns the results page. */
async function search(app: ElectronApplication, window: Page, query: string): Promise<Page> {
  const mode = window.locator('.address-bar__mode');
  if ((await mode.getAttribute('aria-label')) === 'URL mode') {
    await mode.click();
  }
  const bar = window.getByLabel('Search the internet...');
  await bar.fill(query);
  await bar.press('Enter');
  const page = await findTabPage(app, 'portalogia://search/');
  await page.waitForLoadState('load');
  return page;
}

/** Saves the chrome's bookmark popup (opened by a result's star), optionally under another name. */
async function saveBookmarkPopup(window: Page, name?: string): Promise<void> {
  const popup = window.getByRole('dialog', { name: 'Add bookmark' });
  await expect(popup).toBeVisible();
  if (name !== undefined) {
    await popup.getByPlaceholder('Bookmark name').fill(name);
  }
  await popup.getByRole('button', { name: 'Save' }).click();
  await expect(popup).toHaveCount(0);
}

/** Chooses an option in one of the page's drop-downs, as a click would. */
async function pick(page: Page, dropdown: string, option: string): Promise<void> {
  await page.getByRole('combobox', { name: dropdown }).click();
  await page.getByRole('listbox', { name: dropdown }).getByRole('option', { name: option, exact: true }).click();
  await expect(page.getByRole('listbox', { name: dropdown })).toHaveCount(0);
}

test.describe('search results', () => {
  test('URL mode refuses plain words with a hint; the toggle switches to Search mode', async ({ window }) => {
    const mode = window.locator('.address-bar__mode');
    await expect(mode).toHaveAttribute('aria-label', 'URL mode');
    const bar = window.getByLabel('Search the internet...');
    await bar.fill('kittens and puppies');
    await bar.press('Enter');
    await expect(window.locator('.address-bar__hint')).toContainText('Ctrl+Shift+L');
    await mode.click();
    await expect(mode).toHaveAttribute('aria-label', 'Search mode');
    // The placeholder types itself out, only while the bar is empty.
    await bar.fill('');
    await expect(bar).toHaveAttribute('placeholder', 'Search the internet', { timeout: 10_000 });
  });

  test('website rows: title, full address, filter, Load more, safe search always strict', async ({ electronApp, window, searchFixture }) => {
    const page = await search(electronApp, window, 'kittens');
    const rows = page.locator('.search-web__row');
    await expect(rows).toHaveCount(20);
    await expect(page).toHaveTitle('kittens — Search');
    await expect(rows.first().locator('.search-web__url')).toHaveText('https://site0.example.com/page0');

    // The filter narrows what's loaded, by title or address, and asks for nothing.
    const filter = page.getByLabel('Filter search results by title or address');
    await filter.fill('kittens');
    await expect(rows).toHaveCount(1);
    await filter.fill('site1.example');
    await expect(rows).toHaveCount(1);
    await filter.fill('');
    expect(requests(searchFixture)).toHaveLength(1);

    // Load more: one request, appended; then the end.
    await page.getByRole('button', { name: 'Load more' }).click();
    await expect(rows).toHaveCount(40);
    await expect(page.getByText('End of results')).toBeVisible();
    const log = requests(searchFixture);
    expect(log).toHaveLength(2);
    for (const line of log) {
      expect(line).toContain('safesearch=strict');
    }
  });

  test('Back to the results page shows them again without a new request', async ({ electronApp, window, searchFixture, server }) => {
    const page = await search(electronApp, window, 'kittens');
    await expect(page.locator('.search-web__row')).toHaveCount(20);
    await page.evaluate((url) => (window.location.href = url), server.url('/widgets'));
    await findTabPage(electronApp, '/widgets');
    await window.getByRole('button', { name: 'Back' }).click();
    const back = await findTabPage(electronApp, 'portalogia://search/');
    await expect(back.locator('.search-web__row')).toHaveCount(20);
    expect(requests(searchFixture)).toHaveLength(1);
  });

  test('the bookmark star opens the bookmark popup; a bookmarked one comes off at once', async ({ electronApp, window }) => {
    const page = await search(electronApp, window, 'kittens');
    const row = page.locator('.search-web__row').first();
    const star = row.locator('.search-web__star');
    await expect(star).toHaveAttribute('aria-pressed', 'false');
    await star.click();
    // The address bar's popup, starting from the result's own title.
    await expect(window.getByRole('dialog', { name: 'Add bookmark' }).getByPlaceholder('Bookmark name')).toHaveValue('Result 0-0');
    await saveBookmarkPopup(window, 'My kitten page');
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    await expect(row.locator('.search-web__saved-as')).toHaveText('My kitten page');
    await star.click();
    await expect(star).toHaveAttribute('aria-pressed', 'false');
    await expect(window.getByRole('dialog', { name: 'Add bookmark' })).toHaveCount(0);
  });

  test('the keyboard reaches the star: Left onto it, Enter toggles it, Right back to the row', async ({ electronApp, window }) => {
    const page = await search(electronApp, window, 'kittens');
    const row = page.locator('.search-web__row').first();
    const star = row.locator('.search-web__star');
    await expect(star).toBeVisible();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowLeft');
    await expect(star).toHaveClass(/search-web__star--selected/);
    await expect(row).not.toHaveClass(/search-web__row--selected/);
    await page.keyboard.press('Enter');
    await saveBookmarkPopup(window);
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    // Bookmarked: the name it's saved under shows at the right of the row.
    await expect(row.locator('.search-web__saved-as')).toHaveText('Result 0-0');
    await page.keyboard.press('Enter');
    await expect(star).toHaveAttribute('aria-pressed', 'false');
    await expect(row.locator('.search-web__saved-as')).toHaveCount(0);
    await page.keyboard.press('ArrowRight');
    await expect(row).toHaveClass(/search-web__row--selected/);
  });

  test('the bookmark filter: all, bookmarked only, not bookmarked only', async ({ electronApp, window }) => {
    const page = await search(electronApp, window, 'kittens');
    const rows = page.locator('.search-web__row');
    await expect(rows).toHaveCount(20);
    await rows.nth(2).locator('.search-web__star').click();
    await saveBookmarkPopup(window);
    await expect(rows.nth(2).locator('.search-web__star')).toHaveAttribute('aria-pressed', 'true');
    const button = page.getByRole('button', { name: /^Bookmarks:/ });
    await expect(button).toHaveAccessibleName('Bookmarks: All results');
    await button.click();
    await expect(button).toHaveAccessibleName('Bookmarks: Bookmarked only');
    await expect(rows).toHaveCount(1);
    await button.click();
    await expect(button).toHaveAccessibleName('Bookmarks: Not bookmarked only');
    await expect(rows).toHaveCount(19);
    await button.click();
    await expect(rows).toHaveCount(20);
  });

  test('the filter field keeps its place and width in every category; F1–F3 switch categories', async ({ electronApp, window }) => {
    const page = await search(electronApp, window, 'kittens');
    const filter = page.getByLabel('Filter search results by title or address');
    await expect(page.locator('.search-web__row').first()).toBeVisible();
    const at = async () => {
      const box = await filter.boundingBox();
      return { x: Math.round(box!.x), width: Math.round(box!.width) };
    };
    const web = await at();
    // Pressed through Electron's own input, as a keyboard does, so main's tab-jump keys are tried first.
    const press = (code: string) =>
      electronApp.evaluate(({ webContents }, key) => {
        const results = webContents.getAllWebContents().find((contents) => contents.getURL().startsWith('portalogia://search/'));
        results?.sendInputEvent({ type: 'keyDown', keyCode: key });
        results?.sendInputEvent({ type: 'keyUp', keyCode: key });
      }, code);
    await page.bringToFront();
    await press('F2');
    await expect(page.getByRole('tab', { name: 'Images' })).toHaveAttribute('aria-selected', 'true');
    expect(await at()).toEqual(web);
    await press('F3');
    await expect(page.getByRole('tab', { name: 'Videos' })).toHaveAttribute('aria-selected', 'true');
    expect(await at()).toEqual(web);
    await press('F1');
    await expect(page.getByRole('tab', { name: 'Websites' })).toHaveAttribute('aria-selected', 'true');
  });

  test('images: lazy, filtered by size and type, opened in a viewer that closes with Escape', async ({ electronApp, window, searchFixture }) => {
    const page = await search(electronApp, window, 'kittens');
    await expect(page.locator('.search-web__row')).toHaveCount(20);
    expect(requests(searchFixture).filter((line) => line.startsWith('images'))).toHaveLength(0);

    await page.getByRole('tab', { name: 'Images' }).click();
    const tiles = page.locator('.search-images__item');
    await expect(tiles).toHaveCount(60);
    expect(page.url()).toContain('type=images');
    // No time filter for images: Brave can't.
    await expect(page.getByRole('combobox', { name: 'Time' })).toHaveCount(0);

    await pick(page, 'Size', 'Large');
    await expect(tiles).toHaveCount(20);
    await pick(page, 'Size', 'Any size');
    await pick(page, 'Type', 'PNG');
    await expect(tiles).toHaveCount(30);
    await pick(page, 'Type', 'Any type');
    // The filter between the two drop-downs narrows by title or page address.
    await page.getByLabel('Filter search results by title or address').fill('Picture 1');
    await expect(tiles).toHaveCount(11);
    await page.getByLabel('Filter search results by title or address').fill('');

    await tiles.nth(2).locator('button').click();
    const viewer = page.getByRole('dialog');
    await expect(viewer).toBeVisible();
    await expect(viewer.locator('.search-viewer__source')).toHaveText('https://pictures.example.com/2');
    await page.keyboard.press('ArrowRight');
    await expect(viewer.locator('.search-viewer__source')).toHaveText('https://pictures.example.com/3');
    await page.keyboard.press('Escape');
    await expect(viewer).toHaveCount(0);
  });

  test('videos: three to a row, title, thumbnail and address', async ({ electronApp, window }) => {
    const page = await search(electronApp, window, 'kittens');
    await page.getByRole('tab', { name: 'Videos' }).click();
    const boxes = page.locator('.search-videos__item');
    await expect(boxes).toHaveCount(6);
    await expect(boxes.first().locator('.search-videos__title')).toHaveText('Clip 0');
    await expect(boxes.first().locator('.search-videos__url')).toHaveText('https://videos.example.com/watch/0');
    // Layout positions, which the boxes' fade-in (a transform) doesn't move.
    const tops = await boxes.evaluateAll((items) => items.slice(0, 4).map((item) => (item as HTMLElement).offsetTop));
    expect(tops[0]).toBe(tops[1]);
    expect(tops[1]).toBe(tops[2]);
    expect(tops[3]).toBeGreaterThan(tops[0]!);
  });

  test('the keyboard: / finds the filter, Escape leaves it, arrows pick a row, Enter opens it', async ({
    electronApp,
    window,
    searchFixture,
    server,
  }) => {
    // These results point at the local test pages, so Enter has somewhere real to go.
    writeFileSync(
      join(searchFixture, 'web-p0.json'),
      JSON.stringify({
        web: {
          results: [
            { title: 'Widgets page', url: server.url('/widgets') },
            { title: 'Gadgets page', url: server.url('/gadgets') },
          ],
        },
      }),
    );
    const page = await search(electronApp, window, 'kittens');
    const rows = page.locator('.search-web__row');
    await expect(rows).toHaveCount(2);
    // The star sits before the title.
    const starBox = await rows.first().locator('.search-web__star').boundingBox();
    const titleBox = await rows.first().locator('.search-web__title').boundingBox();
    expect(starBox!.x).toBeLessThan(titleBox!.x);

    const filter = page.getByLabel('Filter search results by title or address');
    await page.keyboard.press('/');
    await expect(filter).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(filter).not.toBeFocused();

    await page.keyboard.press('ArrowDown');
    await expect(rows.nth(0)).toHaveClass(/search-web__row--selected/);
    await page.keyboard.press('ArrowDown');
    await expect(rows.nth(1)).toHaveClass(/search-web__row--selected/);
    await expect(rows.nth(0)).not.toHaveClass(/search-web__row--selected/);
    await page.keyboard.press('Enter');
    await findTabPage(electronApp, '/gadgets');
  });

  test('videos: the arrow keys move over the grid', async ({ electronApp, window }) => {
    const page = await search(electronApp, window, 'kittens');
    await page.getByRole('tab', { name: 'Videos' }).click();
    const boxes = page.locator('.search-videos__item');
    await expect(boxes).toHaveCount(6);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('ArrowRight');
    await expect(boxes.nth(0)).toHaveClass(/search-videos__item--selected/);
    await page.keyboard.press('ArrowRight');
    await expect(boxes.nth(1)).toHaveClass(/search-videos__item--selected/);
    await page.keyboard.press('ArrowDown');
    await expect(boxes.nth(4)).toHaveClass(/search-videos__item--selected/);
    await page.keyboard.press('ArrowLeft');
    await expect(boxes.nth(3)).toHaveClass(/search-videos__item--selected/);
  });

  test('Search mode offers recent searches as you type', async ({ electronApp, window }) => {
    await search(electronApp, window, 'kittens playing');
    const bar = window.getByLabel('Search the internet...');
    await bar.click();
    await bar.fill('kit');
    const overlay = await findTabPage(electronApp, 'suggestions.html');
    const row = overlay.locator('.address-bar__suggestion', { hasText: 'kittens playing' });
    await expect(row).toBeVisible();
    // Picking it searches again.
    await row.dispatchEvent('mousedown');
    const page = await findTabPage(electronApp, 'portalogia://search/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('“kittens playing”');
  });

  test('URL mode: the typed text turns bold once it is a valid address', async ({ window }) => {
    const bar = window.getByLabel('Search the internet...');
    await expect(window.locator('.address-bar__mode')).toHaveAttribute('aria-label', 'URL mode');
    await bar.click();
    await bar.fill('hello world');
    await expect(bar).not.toHaveClass(/address-bar__input--valid-url/);
    await bar.fill('example.com');
    await expect(bar).toHaveClass(/address-bar__input--valid-url/);
    expect(Number(await bar.evaluate((input) => getComputedStyle(input).fontWeight))).toBeGreaterThanOrEqual(600);
  });

  test('the quota used up: falls back to Google and locks the toggle', async ({ electronApp, window, searchFixture }) => {
    writeFileSync(join(searchFixture, 'refuse.json'), JSON.stringify({ status: 429, code: 'QUOTA_LIMITED' }));
    const page = await search(electronApp, window, 'kittens');
    await expect(page.getByText(/free searches are used up/)).toBeVisible();
    const mode = window.locator('.address-bar__mode');
    await expect(mode).toBeDisabled();
  });

  test('a website cannot use the search channels', async ({ electronApp, window, server }) => {
    const bar = window.getByLabel('Search the internet...');
    await bar.fill(server.url('/widgets'));
    await bar.press('Enter');
    const site = await findTabPage(electronApp, '/widgets');
    await site.waitForLoadState('load');
    expect(await site.evaluate(() => typeof (window as unknown as { portalogiaSearch?: unknown }).portalogiaSearch)).toBe('undefined');
  });
});
