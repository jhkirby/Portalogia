// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-12

import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ElectronApplication, Page } from 'playwright';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { test, expect, clickMenuItem, findTabPage, openInActiveTab, openNote, setTabState } from './fixtures';

/**
 * A menu drawn by the menu overlay's page, once it's open: one of its three copies (the export menu, the "+" menu
 * and the page's right-click menu), told apart by the menu they show.
 */
async function openOverlayMenu(app: ElectronApplication, name: string): Promise<Page> {
  let found: Page | undefined;
  await expect
    .poll(async () => {
      for (const candidate of app.windows().filter((page) => page.url().includes('export-menu.html'))) {
        if ((await candidate.getByRole('menu', { name, exact: true }).count()) > 0) {
          found = candidate;
          return true;
        }
      }
      return false;
    })
    .toBe(true);
  return found!;
}

/** Answers the next save dialogs with `path`, and counts them. */
async function answerSaveDialog(app: ElectronApplication, path: string): Promise<void> {
  await app.evaluate(({ dialog }, target) => {
    const store = globalThis as unknown as { saveDialogs: number };
    store.saveDialogs = 0;
    dialog.showSaveDialog = (async () => {
      store.saveDialogs += 1;
      return { canceled: false, filePath: target };
    }) as typeof dialog.showSaveDialog;
  }, path);
}

/** Whether `path` holds a PNG of a square picture at least 512 pixels across (the QR code); `false` until it exists. */
function isSquarePng(path: string): boolean {
  if (!existsSync(path)) {
    return false;
  }
  const data = readFileSync(path);
  const signature = data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const width = data.readUInt32BE(16);
  const height = data.readUInt32BE(20);
  return signature && width === height && width >= 512;
}

test.describe('a web page’s right-click menu', () => {
  test('is drawn like the other dropdowns, with Back, Forward, Reload, QR code, PDF, Webfiles and Inspect', async ({
    electronApp,
    window,
    server,
  }) => {
    await openInActiveTab(electronApp, window, server.url('/widgets'));
    const page = await openInActiveTab(electronApp, window, server.url('/gadgets'));
    await page.mouse.click(100, 100, { button: 'right' });
    const overlay = await openOverlayMenu(electronApp, 'Page');
    const menu = overlay.getByRole('menu', { name: 'Page' });
    const rows = menu.getByRole('menuitem');
    await expect(rows).toHaveText([
      'BackAlt+Left',
      'ForwardAlt+Right',
      'ReloadCtrl+R',
      'Create QR CodeCtrl+Shift+Q',
      'Save as PDF',
      'Save Webfiles',
      'Inspect',
    ]);
    // The export menu's look, and no rules between sections.
    await expect(menu).toHaveClass(/export-menu/);
    await expect(menu.locator('hr, [role="separator"]')).toHaveCount(0);
    await expect(menu.getByRole('menuitem', { name: /^Back/ })).toBeEnabled();
    await expect(menu.getByRole('menuitem', { name: /^Forward/ })).toBeDisabled();

    // Up and Down move between the usable rows (Forward is skipped), and Enter picks one.
    await overlay.keyboard.press('ArrowDown');
    await expect(menu.getByRole('menuitem', { name: /^Back/ })).toBeFocused();
    await overlay.keyboard.press('ArrowDown');
    await expect(menu.getByRole('menuitem', { name: /^Reload/ })).toBeFocused();
    await overlay.keyboard.press('ArrowUp');
    await overlay.keyboard.press('Enter');
    await expect(window.locator('form.address-bar input')).toHaveValue(server.url('/widgets'));
    await expect(menu).toHaveCount(0);

    // A row clicked: the QR code, saved where the user picks.
    const qrPath = join(mkdtempSync(join(tmpdir(), 'portalogia-qr-menu-')), 'page.png');
    await answerSaveDialog(electronApp, qrPath);
    await page.mouse.click(100, 100, { button: 'right' });
    await (await openOverlayMenu(electronApp, 'Page')).getByRole('menuitem', { name: /^Create QR Code/ }).click();
    await expect.poll(() => isSquarePng(qrPath)).toBe(true);

    // Escape shuts it.
    await page.mouse.click(100, 100, { button: 'right' });
    const again = await openOverlayMenu(electronApp, 'Page');
    await again.keyboard.press('Escape');
    await expect(again.getByRole('menu', { name: 'Page' })).toHaveCount(0);
  });
});

/** The rows of the open page menu, each as its text. */
async function pageMenuRows(app: ElectronApplication): Promise<string[]> {
  const overlay = await openOverlayMenu(app, 'Page');
  return overlay.getByRole('menu', { name: 'Page' }).getByRole('menuitem').allTextContents();
}

/** Every page's address, for finding a tab a menu opened. */
function pageUrls(app: ElectronApplication): Promise<string[]> {
  return app.evaluate(({ webContents }) => webContents.getAllWebContents().map((contents) => contents.getURL()));
}

test.describe('a web page’s right-click menu over selected text', () => {
  test('offers Copy, Search in New Tab and Inspect; Copy copies, and Search opens a tab searching for it', async ({
    electronApp,
    window,
    server,
  }) => {
    const page = await openInActiveTab(electronApp, window, server.url('/widgets'));
    const heading = page.locator('h1');
    await heading.selectText();
    await heading.click({ button: 'right' });
    expect(await pageMenuRows(electronApp)).toEqual(['CopyCtrl+C', 'Search in New Tab', 'Inspect']);

    await electronApp.evaluate(({ clipboard }) => clipboard.writeText('before'));
    await (await openOverlayMenu(electronApp, 'Page')).getByRole('menuitem', { name: /^Copy/ }).click();
    await expect.poll(() => electronApp.evaluate(({ clipboard }) => clipboard.readText())).toBe('Widgets');

    const tabs = window.getByRole('tablist', { name: 'Open tabs' }).getByRole('tab');
    await expect(tabs).toHaveCount(1);
    await heading.selectText();
    await heading.click({ button: 'right' });
    await (await openOverlayMenu(electronApp, 'Page')).getByRole('menuitem', { name: 'Search in New Tab' }).click();
    await expect(tabs).toHaveCount(2);
    await expect.poll(async () => (await pageUrls(electronApp)).some((url) => /[?&/]q=Widgets|search.*Widgets/.test(url))).toBe(true);
  });

  test('Search in New Tab is off while the workspace has no room for another tab', async ({ electronApp, window, server }) => {
    const page = await openInActiveTab(electronApp, window, server.url('/widgets'));
    const tabs = window.getByRole('tablist', { name: 'Open tabs' }).getByRole('tab');
    for (let count = 1; count < 7; count += 1) {
      await window.evaluate(() => window.portalogia.createTab());
    }
    await expect(tabs).toHaveCount(7);
    await tabs.first().click();
    const heading = page.locator('h1');
    await heading.selectText();
    await heading.click({ button: 'right' });
    const overlay = await openOverlayMenu(electronApp, 'Page');
    await expect(overlay.getByRole('menuitem', { name: 'Search in New Tab' })).toBeDisabled();
  });

  test('while editing, Highlight marks the selection; and with nothing selected, Add Comment and Add Text Box', async ({
    electronApp,
    window,
    server,
  }) => {
    const page = await openInActiveTab(electronApp, window, server.url('/widgets'));
    await setTabState(electronApp, window, 'editing');
    const heading = page.locator('h1');
    await heading.selectText();
    await heading.click({ button: 'right' });
    expect(await pageMenuRows(electronApp)).toEqual(['CopyCtrl+C', 'Search in New Tab', 'Highlight', 'Inspect']);
    await (await openOverlayMenu(electronApp, 'Page')).getByRole('menuitem', { name: 'Highlight' }).click();
    await expect(page.locator('.portalogia-highlight')).toHaveText('Widgets');

    await page.mouse.click(300, 300, { button: 'right' });
    const rows = await pageMenuRows(electronApp);
    expect(rows).toContain('Add Comment');
    expect(rows).toContain('Add Text Box');
    expect(rows.indexOf('Add Comment')).toBeLessThan(rows.indexOf('Inspect'));
    await (await openOverlayMenu(electronApp, 'Page')).getByRole('menuitem', { name: 'Add Comment' }).click();
    // The comment tool is on, and a new comment is open for typing where the click was.
    await expect(
      window.getByRole('complementary', { name: 'Tools' }).getByRole('button', { name: /comments/i }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('portalogia-comments-root');
  });

  test('without the editing state there is no Highlight, Add Comment or Add Text Box', async ({ electronApp, window, server }) => {
    const page = await openInActiveTab(electronApp, window, server.url('/widgets'));
    await page.mouse.click(300, 300, { button: 'right' });
    const rows = await pageMenuRows(electronApp);
    expect(rows).not.toContain('Add Comment');
    expect(rows).not.toContain('Add Text Box');
  });
});

test.describe('a note’s and a PDF’s right-click menu', () => {
  test('a note’s: Back, Forward and its exports; with text selected, Copy first', async ({ electronApp, window }) => {
    const notePath = join(mkdtempSync(join(tmpdir(), 'portalogia-note-menu-')), 'menu.md');
    writeFileSync(notePath, '# Reading list\n\nSome words here.\n');
    const note = await openNote(electronApp, window, notePath);
    const heading = note.locator('h1').first();
    await expect(heading).toHaveText('Reading list');

    await note.mouse.click(400, 400, { button: 'right' });
    expect(await pageMenuRows(electronApp)).toEqual([
      'BackAlt+Left',
      'ForwardAlt+Right',
      'Save as PDF',
      'Save as Markdown',
      'Save as Text',
    ]);
    await (await openOverlayMenu(electronApp, 'Page')).keyboard.press('Escape');

    await heading.selectText();
    await heading.click({ button: 'right' });
    const rows = await pageMenuRows(electronApp);
    expect(rows[0]).toBe('CopyCtrl+C');
    expect(rows).toContain('Save as Markdown');
    await electronApp.evaluate(({ clipboard }) => clipboard.writeText('before'));
    await (await openOverlayMenu(electronApp, 'Page')).getByRole('menuitem', { name: /^Copy/ }).click();
    await expect.poll(() => electronApp.evaluate(({ clipboard }) => clipboard.readText())).toBe('Reading list');
  });

  // A PDF doesn't open in the e2e launch (its tab stays empty, as the other PDF tests that open one find), and the
  // empty tab's background takes the right button for itself — so this can't run until PDFs open there again.
  test.fixme('a PDF’s: Back, Forward and Save as PDF', async ({ electronApp, window }) => {
    const document = await PDFDocument.create();
    const font = await document.embedFont(StandardFonts.Helvetica);
    document.addPage([600, 800]).drawText('Hello from a PDF', { x: 50, y: 700, size: 24, font });
    const pdfPath = join(mkdtempSync(join(tmpdir(), 'portalogia-pdf-menu-')), 'menu.pdf');
    writeFileSync(pdfPath, await document.save());
    await electronApp.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog;
    }, pdfPath);
    await window.evaluate(() => window.portalogia.createPdfTab());
    await window.getByRole('complementary', { name: 'Tools' }).getByRole('button', { name: 'Open', exact: true }).click();
    const pdf = await findTabPage(electronApp, 'pdf.html');
    // Open once the tab has states (its pages aren't drawn in a window off the screen, but the menu needs none).
    await expect(pdf.locator('.content-state-badge')).toHaveText('Focused');

    await pdf.mouse.click(300, 300, { button: 'right' });
    expect(await pageMenuRows(electronApp)).toEqual(['BackAlt+Left', 'ForwardAlt+Right', 'Save as PDF']);
  });
});

test.describe('the QR code button', () => {
  test('sits just left of the ad blocker, and it and Ctrl+Shift+Q save the page’s QR code where the user picks', async ({
    electronApp,
    window,
    server,
  }) => {
    await openInActiveTab(electronApp, window, server.url('/widgets'));
    const qr = window.getByRole('button', { name: 'Create QR code for this page' });
    const shield = window.getByRole('button', { name: /ad blocker for/ });
    await expect(qr).toBeVisible();
    const qrBox = (await qr.boundingBox())!;
    const shieldBox = (await shield.boundingBox())!;
    expect(qrBox.x + qrBox.width).toBeLessThanOrEqual(shieldBox.x + 1);
    expect(Math.abs(qrBox.y - shieldBox.y)).toBeLessThan(4);
    await qr.hover();
    await expect(qr).toHaveAttribute('data-tooltip', /Create QR code for this page \(Ctrl\+Shift\+Q\)/);

    const dir = mkdtempSync(join(tmpdir(), 'portalogia-qr-'));
    await answerSaveDialog(electronApp, join(dir, 'button.png'));
    await qr.click();
    await expect.poll(() => isSquarePng(join(dir, 'button.png'))).toBe(true);

    await answerSaveDialog(electronApp, join(dir, 'shortcut.png'));
    await clickMenuItem(electronApp, 'Create QR Code');
    await expect.poll(() => isSquarePng(join(dir, 'shortcut.png'))).toBe(true);
  });

  test('isn’t shown on the home page', async ({ window }) => {
    await expect(window.locator('form.address-bar')).toBeVisible();
    await expect(window.getByRole('button', { name: 'Create QR code for this page' })).toHaveCount(0);
  });
});

test.describe('the address bar', () => {
  test('glows along its border while the pointer is over it', async ({ electronApp, window, server }) => {
    await openInActiveTab(electronApp, window, server.url('/widgets'));
    const bar = window.locator('form.address-bar');
    await window.mouse.move(5, 5);
    await expect(bar).toHaveCSS('box-shadow', 'none');
    await bar.hover();
    await expect(bar).not.toHaveCSS('box-shadow', 'none');
  });
});

test.describe('the export menu', () => {
  test('calls a web page’s HTML, CSS and JS files “Webfiles”', async ({ electronApp, window, server }) => {
    await openInActiveTab(electronApp, window, server.url('/widgets'));
    // The page's tools, Export among them, are live while the page itself is unfocused.
    await setTabState(electronApp, window, 'unfocused');
    await window.getByRole('button', { name: 'Export', exact: true }).click();
    const menu = await openOverlayMenu(electronApp, 'Export');
    await expect(menu.getByRole('menuitem', { name: 'Webfiles' })).toBeVisible();
    await expect(menu.getByText('HTML/CSS/JS')).toHaveCount(0);
  });
});
