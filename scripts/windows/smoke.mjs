// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

/**
 * Starts a built Portalogia.exe on a throwaway profile and checks it comes up whole: the window, then a tab of every
 * kind, each page loaded with no refusal to load its own files, and the terminal's shell started (node-pty runs from
 * outside app.asar, so this is the check that its native parts were left unpacked), and the ad blocker stops an ad
 * network's request from a web page (its engine ships inside app.asar, SEC-012; this check needs the internet).
 * This is the hardened build's own test: its fuses turn off `--inspect`, which the e2e suite's launcher needs, so
 * it's reached through Chromium's DevTools port instead.
 *
 * Usage: node scripts/windows/smoke.mjs <path to Portalogia.exe>
 * Exits 0 when every check passes, 1 otherwise. Never touches the real profile in %APPDATA%.
 */

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

/* global window, document, Image -- in the functions passed to evaluate, which run in the app's pages */

const [exePath] = process.argv.slice(2);
if (!exePath || !existsSync(exePath)) {
  console.error('Usage: node smoke.mjs <path to Portalogia.exe>');
  process.exit(2);
}

/** Each kind of tab: how the chrome opens it, and the page its view loads. */
const TAB_KINDS = [
  { kind: 'markdown', create: 'createMarkdownTab', page: /\/markdown\.html/ },
  { kind: 'pdf', create: 'createPdfTab', page: /\/pdf\.html/ },
  { kind: 'history', create: 'createHistoryTab', page: /\/history\.html/ },
  { kind: 'bookmarks', create: 'createBookmarksTab', page: /\/bookmarks\.html/ },
  { kind: 'secrets', create: 'createSecretsTab', page: /\/secrets\.html/ },
  { kind: 'terminal', create: 'createTerminalTab', page: /\/terminal\.html/ },
];

const STARTUP_MS = 30_000;
const profile = mkdtempSync(join(tmpdir(), 'portalogia-smoke-'));
const app = spawn(exePath, [`--user-data-dir=${profile}`, '--remote-debugging-port=0'], { stdio: 'ignore' });
let exitCode = null;
app.on('exit', (code) => {
  exitCode = code;
});

const failures = [];
const check = (ok, message) => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${message}`);
  if (!ok) {
    failures.push(message);
  }
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Polls until `find` returns something, or the time is up. */
async function waitFor(find, timeoutMs, what) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (exitCode !== null) {
      throw new Error(`the app exited (code ${exitCode}) while waiting for ${what}`);
    }
    const found = await find();
    if (found) {
      return found;
    }
    await sleep(200);
  }
  throw new Error(`timed out waiting for ${what}`);
}

let browser = null;
try {
  // Chromium writes the port it picked here once DevTools is listening.
  const portFile = join(profile, 'DevToolsActivePort');
  const port = await waitFor(() => existsSync(portFile) && readFileSync(portFile, 'utf-8').split('\n')[0], STARTUP_MS, 'DevTools');
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const context = browser.contexts()[0];
  const refused = [];
  const watch = (page) =>
    page.on('console', (message) => {
      if (/Not allowed to load local resource|ERR_FILE_NOT_FOUND|Failed to load module script/i.test(message.text())) {
        refused.push(`${page.url()}: ${message.text()}`);
      }
    });
  context.pages().forEach(watch);
  context.on('page', watch);

  // A fresh profile opens on the password screen first (a packaged build has no way past it): set a throwaway one.
  const gate = await waitFor(
    () => context.pages().find((page) => /\/(?:setup|index)\.html(?:[?#].*)?$/.test(page.url())),
    STARTUP_MS,
    'the password screen',
  );
  if (/\/setup\.html/.test(gate.url())) {
    for (const step of ['Set Password', 'Retype Password']) {
      const box = gate.locator(`.password-box__input[aria-label="${step}"]`);
      await box.waitFor({ timeout: STARTUP_MS });
      await box.fill('smoke-test-pass');
      await box.press('Enter');
    }
    check(true, 'the password screen took a new password');
  }

  const chrome = await waitFor(() => context.pages().find((page) => /\/index\.html(?:[?#].*)?$/.test(page.url())), STARTUP_MS, 'the window');
  await chrome.getByRole('tablist', { name: 'Open tabs' }).getByRole('tab').first().waitFor({ timeout: STARTUP_MS });
  check(true, 'the window opened with its first tab');
  // A web page asks an ad network for a picture; the blocker must stop it. It has to be a web page: the app's own
  // pages may load no web pictures at all (SEC-026), so a request from one never reaches the blocker. A page on this
  // computer won't do either (the built app doesn't open `http://127.0.0.1` pages, nor `about:blank` from the
  // address bar), so the first tab opens example.com, the domain kept for examples: this check needs the internet.
  const pageUrl = 'https://example.com/';
  try {
    const went = await chrome.evaluate(async (url) => {
      const state = await window.portalogia.getState();
      return state.ok && state.data.activeTabId
        ? window.portalogia.navigate(state.data.activeTabId, url)
        : { ok: false, message: 'no active tab' };
    }, pageUrl);
    if (!went.ok) {
      throw new Error(`the page wasn't opened: ${went.message}`);
    }
    const web = await waitFor(
      () => context.pages().find((candidate) => candidate.url() === pageUrl),
      15_000,
      `${pageUrl} (is this computer online?)`,
    );
    await web.waitForLoadState('load');
    const adFailures = [];
    web.on('requestfailed', (request) => {
      if (request.url().includes('googlesyndication.com')) {
        adFailures.push(request.failure()?.errorText ?? '');
      }
    });
    const blocked = await waitFor(
      async () => {
        await web.evaluate(() => {
          new Image().src = `https://pagead2.googlesyndication.com/pagead/show_ads.js?${Math.random()}`;
        });
        await sleep(300);
        return adFailures.includes('net::ERR_BLOCKED_BY_CLIENT');
      },
      20_000,
      'the ad blocker',
    ).catch(() => false);
    check(blocked, 'the ad blocker stopped an ad network’s request');
  } catch (error) {
    check(false, `the ad blocker: ${error.message}`);
  }

  for (const { kind, create, page } of TAB_KINDS) {
    try {
      await chrome.evaluate((method) => window.portalogia[method](), create);
      const view = await waitFor(() => context.pages().find((candidate) => page.test(candidate.url())), 15_000, `a ${kind} tab`);
      await view.waitForLoadState('load');
      const drawn = await view.evaluate(() => document.body !== null && document.body.childElementCount > 0);
      check(drawn, `a ${kind} tab loaded its page`);
      if (kind === 'terminal') {
        // The shell's first output, a prompt or a banner, in xterm's DOM rows.
        const started = await view
          .waitForFunction(() => (document.querySelector('.xterm-rows')?.textContent ?? '').trim().length > 0, null, { timeout: 15_000 })
          .then(() => true)
          .catch(() => false);
        check(started, 'the terminal’s shell started');
      }
    } catch (error) {
      check(false, `a ${kind} tab: ${error.message}`);
    }
  }
  check(refused.length === 0, refused.length === 0 ? 'no page was refused its own files' : `pages were refused files:\n    ${refused.join('\n    ')}`);
} catch (error) {
  check(false, error.message);
} finally {
  // The whole tree first, while the main process still links it: closing the DevTools connection can end the main
  // process alone and leave its renderers, utility processes and the terminal's shell running.
  if (app.pid !== undefined) {
    spawnSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe'), ['/pid', String(app.pid), '/T', '/F'], {
      stdio: 'ignore',
    });
  }
  await browser?.close().catch(() => undefined);
  await sleep(1000);
  // Retried: the profile's files are let go a moment after the processes end.
  rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}

if (failures.length > 0) {
  console.error(`Smoke test failed: ${failures.length} check(s).`);
  process.exit(1);
}
console.log('Smoke test passed.');
