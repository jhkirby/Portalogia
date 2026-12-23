// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import { clickMenuItem, E2E_MAIN, e2eEnv, expect, findChromeWindow, findTabPage, test } from './fixtures';

// Settings → Security: changing the password, and the settings main reads (autofill in new tabs).

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PASSWORD = 'first-password';
const NEXT_PASSWORD = 'second-password';

function launch(userDataDir: string): Promise<ElectronApplication> {
  const env = e2eEnv();
  delete env['PORTALOGIA_TEST_SKIP_PASSWORD_GATE'];
  return electron.launch({ args: [join(ROOT_DIR, E2E_MAIN), `--user-data-dir=${userDataDir}`], cwd: ROOT_DIR, env });
}

async function setFirstPassword(app: ElectronApplication): Promise<Page> {
  await expect.poll(() => app.windows().some((page) => page.url().includes('/setup.html')), { timeout: 25_000 }).toBe(true);
  const gate = app.windows().find((page) => page.url().includes('/setup.html'))!;
  const box = gate.locator('.password-box__input');
  for (let i = 0; i < 2; i += 1) {
    await box.fill(PASSWORD);
    await box.press('Enter');
  }
  return findChromeWindow(app);
}

async function openSecurity(chrome: Page): Promise<Page> {
  await chrome.getByRole('button', { name: 'Settings', exact: true }).click();
  const popup = chrome.getByRole('dialog', { name: 'Settings' });
  await popup.getByRole('tab', { name: 'Security' }).click();
  return chrome;
}

let userDataDir: string;

test.describe.configure({ timeout: 120_000 });

test.beforeEach(() => {
  userDataDir = mkdtempSync(join(tmpdir(), 'portalogia-settings-security-'));
});

test.afterEach(() => {
  rmSync(userDataDir, { recursive: true, force: true });
});

test('Change password refuses a wrong current password, and the new one unlocks the secrets next time', async () => {
  const app = await launch(userDataDir);
  try {
    const chrome = await openSecurity(await setFirstPassword(app));
    const popup = chrome.getByRole('dialog', { name: 'Settings' });
    await popup.getByRole('button', { name: 'Change', exact: true }).click();
    const box = popup.locator('.password-box__input');

    await expect(box).toHaveAttribute('aria-label', 'Enter Password');
    await box.fill('not-the-password');
    await box.press('Enter');
    await expect(box).toHaveAttribute('aria-label', 'New Password');
    await box.fill(NEXT_PASSWORD);
    await box.press('Enter');
    await box.fill(NEXT_PASSWORD);
    await box.press('Enter');
    await expect(popup.getByText('That password is not right')).toBeVisible();
    await expect(box).toHaveAttribute('aria-label', 'Enter Password');

    await box.fill(PASSWORD);
    await box.press('Enter');
    await box.fill(NEXT_PASSWORD);
    await box.press('Enter');
    await box.fill(NEXT_PASSWORD);
    await box.press('Enter');
    await expect(popup.getByText('Password changed.')).toBeVisible();
    await expect(box).toHaveCount(0);
  } finally {
    await app.close();
  }

  const again = await launch(userDataDir);
  try {
    await findChromeWindow(again);
    await clickMenuItem(again, 'New Secrets Tab');
    const page = await findTabPage(again, 'secrets.html');
    const box = page.locator('.password-box__input');
    await box.fill(PASSWORD);
    await box.press('Enter');
    await expect(box).toHaveValue('');
    await expect(page.locator('.secrets-lock__open')).toHaveCount(0);
    await box.fill(NEXT_PASSWORD);
    await box.press('Enter');
    await expect(page.locator('.secrets-lock__open')).toBeVisible();
  } finally {
    await again.close();
  }
});

test('with Autofill in new tabs off, a new tab starts with its autofill off', async ({ server }) => {
  const app = await launch(userDataDir);
  try {
    const chrome = await openSecurity(await setFirstPassword(app));
    const popup = chrome.getByRole('dialog', { name: 'Settings' });
    await popup.getByRole('switch', { name: 'Autofill in new tabs' }).click();
    await expect(popup.getByRole('switch', { name: 'Autofill in new tabs' })).toHaveAttribute('aria-checked', 'false');
    await chrome.keyboard.press('Escape');

    await clickMenuItem(app, 'New Tab');
    // The autofill button shows only on a web page.
    const addressBar = chrome.getByLabel('Search the internet...');
    await addressBar.fill(server.url('/widgets'));
    await addressBar.press('Enter');
    await expect(chrome.getByRole('button', { name: 'Turn on secrets autofill for this tab' })).toBeVisible();
  } finally {
    await app.close();
  }
});
