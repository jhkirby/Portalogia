// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

import { createServer, type Server } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import { test, expect, E2E_MAIN, e2eEnv, findChromeWindow, openInActiveTab, activateWindow } from './fixtures';

// Saved secrets (SEC-005) are filled only once the user clicks or tabs into one of their boxes, never on load nor by a
// page's own script; only into boxes plainly on show, in the tab's own page (never a frame), in a form that sends to
// this site; a password only into a password box; only on the very page they were saved for; and only while the tab's
// autofill button is on. The login page has a box of each kind, each with its own secret.

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const LOGIN_FORM = `<!doctype html><title>Login</title>
<style>.later { display: none } .later.open { display: block }</style>
<form id="main">
  <button type="button" id="before">Before</button>
  <input id="user" type="text">
  <input id="pw" type="password">
  <input id="hidden" type="hidden">
  <input id="ghost" type="text" style="opacity: 0">
  <div style="visibility: hidden"><input id="unseen" type="text"></div>
  <input id="tiny" type="text" style="width: 1px; height: 1px; padding: 0; border: 0">
  <input id="offscreen" type="text" style="position: absolute; left: -9999px">
  <div class="later" id="later-box"><input id="later" type="text"></div>
</form>
<form id="away" action="https://elsewhere.example/collect">
  <input id="away-user" type="text">
  <input id="away-pw" type="password">
</form>
<form id="swapped"><input id="swap" type="text"></form>
<iframe src="/frame"></iframe>`;

/** Same origin as the page, with a box whose selector has a secret saved: a frame is still never filled. */
const FRAME_PAGE = `<!doctype html><title>Frame</title><input id="framed" type="text">`;

/** Every box with a secret saved for it: its value, and the kind of box it was first filled into, if it has been. */
const SECRETS: Readonly<Record<string, { readonly value: string; readonly box: 'password' | 'text' | null }>> = {
  '#user': { value: 'synthetic.user', box: null },
  '#pw': { value: 'Synthetic-Pass-123', box: null },
  '#hidden': { value: 'hidden-value', box: null },
  '#ghost': { value: 'ghost-value', box: null },
  '#unseen': { value: 'unseen-value', box: null },
  '#tiny': { value: 'tiny-value', box: null },
  '#offscreen': { value: 'offscreen-value', box: null },
  '#later': { value: 'later-value', box: null },
  '#away-user': { value: 'away-user-value', box: null },
  '#away-pw': { value: 'away-pw-value', box: null },
  // A password, learned in a password box: never filled into the plain text box here.
  '#swap': { value: 'swap-value', box: 'password' },
  '#framed': { value: 'framed-value', box: null },
};

/** The boxes in the main form that must stay empty: not on show. */
const HIDDEN_BOXES = ['#hidden', '#ghost', '#unseen', '#tiny', '#offscreen'];

let server: Server;
let origin = '';
let userDataDir = '';

test.beforeAll(async () => {
  server = createServer((request, response) => {
    const path = (request.url ?? '').split('?')[0];
    // `/other` is the same form on another page of the site: the secrets were saved for `/login` alone.
    const body = path === '/login' || path === '/other' ? LOGIN_FORM : path === '/frame' ? FRAME_PAGE : null;
    response.writeHead(body ? 200 : 404, { 'content-type': 'text/html' }).end(body ?? 'Not found');
  });
  await new Promise<void>((resolveListen) => server.listen(0, resolveListen));
  origin = `http://localhost:${(server.address() as AddressInfo).port}`;

  // The store reads its file once, at launch: save the secrets with the app's own encryption, then start afresh.
  userDataDir = mkdtempSync(join(tmpdir(), 'portalogia-e2e-secrets-'));
  const seeding = await launch();
  await seeding.evaluate(
    ({ app, safeStorage }, { source, secrets }) => {
      const list = Object.entries(secrets).map(([element, { value, box }], index) => ({
        id: `secret-${index}`,
        name: element,
        source,
        element,
        secret: value,
        fill: true,
        box,
      }));
      const data = safeStorage.encryptString(JSON.stringify(list)).toString('base64');
      const fs = process.getBuiltinModule('node:fs');
      const path = process.getBuiltinModule('node:path');
      fs.writeFileSync(path.join(app.getPath('userData'), 'secrets.json'), JSON.stringify({ version: 1, data }));
    },
    { source: `${origin}/login`, secrets: SECRETS },
  );
  await seeding.close();
});

test.afterAll(async () => {
  await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
  rmSync(userDataDir, { recursive: true, force: true });
});

/** Launches the app on this file's own profile, which keeps the saved secrets between launches. */
function launch(): Promise<ElectronApplication> {
  return electron.launch({ args: [join(ROOT_DIR, E2E_MAIN), `--user-data-dir=${userDataDir}`], cwd: ROOT_DIR, env: e2eEnv() });
}

/** The chrome window, once its first tab has settled (as the shared `window` fixture waits). */
async function settledWindow(app: ElectronApplication): Promise<Page> {
  const window = await findChromeWindow(app);
  await window.getByRole('tablist', { name: 'Open tabs' }).getByRole('tab').first().waitFor();
  await expect(window.locator('.tab-bar__spinner')).toHaveCount(0);
  await activateWindow(app);
  return window;
}

/** Each box's value, by selector. */
function valuesOf(page: Page, selectors: readonly string[]): Promise<Record<string, string>> {
  return page.evaluate(
    (list) => Object.fromEntries(list.map((selector) => [selector, (document.querySelector(selector) as HTMLInputElement).value])),
    selectors,
  );
}

/** What every box is expected to hold: empty unless named. */
function emptyBut(selectors: readonly string[], filled: Readonly<Record<string, string>> = {}): Record<string, string> {
  return Object.fromEntries(selectors.map((selector) => [selector, filled[selector] ?? '']));
}

/**
 * Opens a page of the login form, and waits until its secrets have had time to arrive: the form is never filled before
 * a click, so there's nothing on the page to wait for.
 */
async function openLogin(app: ElectronApplication, window: Page, path: string): Promise<Page> {
  const page = await openInActiveTab(app, window, `${origin}${path}`);
  await page.waitForTimeout(750);
  return page;
}

test.describe('secrets autofill', () => {
  test('nothing fills on load or by a script; a click fills its form, and only the boxes on show', async () => {
    const app = await launch();
    try {
      const window = await settledWindow(app);
      const page = await openLogin(app, window, '/login');
      const mainForm = ['#user', '#pw', ...HIDDEN_BOXES, '#later'];
      expect(await valuesOf(page, mainForm)).toEqual(emptyBut(mainForm));

      // A page's own script focusing or clicking the box is not the user picking it.
      await page.evaluate(() => {
        const user = document.querySelector('#user') as HTMLInputElement;
        user.focus();
        user.click();
        user.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      });
      await page.waitForTimeout(300);
      expect(await valuesOf(page, mainForm)).toEqual(emptyBut(mainForm));

      // The user's click fills the box and the rest of its form that's on show.
      await page.click('#user');
      await expect
        .poll(() => valuesOf(page, mainForm))
        .toEqual(emptyBut(mainForm, { '#user': 'synthetic.user', '#pw': 'Synthetic-Pass-123' }));

      // A box of the form shown later fills at the next click.
      await page.evaluate(() => document.querySelector('#later-box')!.classList.add('open'));
      await page.click('#pw');
      await expect.poll(() => valuesOf(page, ['#later'])).toEqual({ '#later': 'later-value' });
    } finally {
      await app.close();
    }
  });

  test('a form sending elsewhere, a frame, a password in a text box and another page of the site are never filled', async () => {
    const app = await launch();
    try {
      const window = await settledWindow(app);
      let page = await openLogin(app, window, '/login?checks');

      await page.click('#away-user');
      await page.click('#swap');
      await page.frameLocator('iframe').locator('#framed').click();
      await page.waitForTimeout(300);
      expect(await valuesOf(page, ['#away-user', '#away-pw', '#swap'])).toEqual(emptyBut(['#away-user', '#away-pw', '#swap']));
      const frame = page.frames().find((candidate) => candidate.url().endsWith('/frame'))!;
      expect(await frame.evaluate(() => (document.querySelector('#framed') as HTMLInputElement).value)).toBe('');

      // The same form on another page of the site: the secrets were saved for /login alone.
      page = await openLogin(app, window, '/other');
      await page.click('#user');
      await page.waitForTimeout(300);
      expect(await valuesOf(page, ['#user', '#pw'])).toEqual(emptyBut(['#user', '#pw']));
    } finally {
      await app.close();
    }
  });

  test('tabbing into a box fills it as a click does', async () => {
    const app = await launch();
    try {
      const window = await settledWindow(app);
      const page = await openLogin(app, window, '/login?tab');
      await page.focus('#before');
      await page.keyboard.press('Tab');
      await expect.poll(() => valuesOf(page, ['#user', '#pw'])).toEqual({ '#user': 'synthetic.user', '#pw': 'Synthetic-Pass-123' });
    } finally {
      await app.close();
    }
  });

  test("the toolbar's autofill button turns filling off for the tab; a new tab starts on", async () => {
    const app = await launch();
    try {
      const window = await settledWindow(app);
      // Its own address: the last test's tab comes back at launch, and a page found at the same one may be its, mid-load.
      let page = await openLogin(app, window, '/login?toolbar');

      // It sits directly left of the ad blocker.
      const turnOff = window.getByRole('button', { name: 'Turn off secrets autofill for this tab' });
      const adBlock = window.getByRole('button', { name: /ad blocker for localhost/ });
      const [autofillBox, adBlockBox] = [await turnOff.boundingBox(), await adBlock.boundingBox()];
      expect(autofillBox!.x + autofillBox!.width).toBeLessThanOrEqual(adBlockBox!.x);
      expect(adBlockBox!.x - (autofillBox!.x + autofillBox!.width)).toBeLessThan(16);

      await turnOff.click();
      const turnOn = window.getByRole('button', { name: 'Turn on secrets autofill for this tab' });
      await expect(turnOn).toHaveAttribute('aria-pressed', 'true');

      // Off: a click on a reloaded page fills nothing.
      await page.reload();
      await page.waitForLoadState('load');
      await page.waitForTimeout(750);
      await page.click('#user');
      await page.waitForTimeout(300);
      expect(await valuesOf(page, ['#user', '#pw'])).toEqual({ '#user': '', '#pw': '' });

      // Back on: the page showing is ready at once, for the next click.
      await turnOn.click();
      await page.waitForTimeout(300);
      await page.click('#pw');
      await expect.poll(() => valuesOf(page, ['#user', '#pw'])).toEqual({ '#user': 'synthetic.user', '#pw': 'Synthetic-Pass-123' });

      // Per tab: a new tab starts with autofill on, whatever another tab's is.
      await window.getByRole('button', { name: 'Turn off secrets autofill for this tab' }).click();
      const tabs = window.getByRole('tablist', { name: 'Open tabs' }).getByRole('tab');
      await window.evaluate(() => window.portalogia.createTab());
      await expect(tabs).toHaveCount(2);
      await expect(window.locator('.tab-bar__spinner')).toHaveCount(0);
      page = await openLogin(app, window, '/login?second');
      await page.click('#user');
      await expect.poll(() => valuesOf(page, ['#user'])).toEqual({ '#user': 'synthetic.user' });
    } finally {
      await app.close();
    }
  });
});
