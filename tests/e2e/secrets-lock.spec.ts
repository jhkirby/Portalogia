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

// A Secrets tab while the secrets are locked (SEC-014): the unlock box, and nothing of the secrets until the password.

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PASSWORD = 'correct-horse';

function launch(userDataDir: string): Promise<ElectronApplication> {
  const env = e2eEnv();
  delete env['PORTALOGIA_TEST_SKIP_PASSWORD_GATE'];
  return electron.launch({ args: [join(ROOT_DIR, E2E_MAIN), `--user-data-dir=${userDataDir}`], cwd: ROOT_DIR, env });
}

async function findGate(app: ElectronApplication): Promise<Page> {
  await expect.poll(() => app.windows().some((page) => page.url().includes('/setup.html')), { timeout: 25_000 }).toBe(true);
  const gate = app.windows().find((page) => page.url().includes('/setup.html'));
  if (!gate) {
    throw new Error('no password screen');
  }
  return gate;
}

let userDataDir: string;

// Each test starts the app two or three times, and a password takes half a second to check.
test.describe.configure({ timeout: 120_000 });

test.beforeEach(() => {
  userDataDir = mkdtempSync(join(tmpdir(), 'portalogia-secrets-lock-'));
});

test.afterEach(() => {
  rmSync(userDataDir, { recursive: true, force: true });
});

test('a Secrets tab opened while locked asks for the password, and shows the table once it is given', async () => {
  const first = await launch(userDataDir);
  try {
    const gate = await findGate(first);
    const box = gate.locator('.password-box__input');
    await box.fill(PASSWORD);
    await box.press('Enter');
    await box.fill(PASSWORD);
    await box.press('Enter');
    await findChromeWindow(first);
  } finally {
    await first.close();
  }

  // A new start: the password is set, so no screen, but the secrets start locked.
  const app = await launch(userDataDir);
  try {
    await findChromeWindow(app);
    await clickMenuItem(app, 'New Secrets Tab');
    const page = await findTabPage(app, 'secrets.html');
    const box = page.locator('.password-box__input');
    await expect(box).toHaveAttribute('aria-label', 'Enter Password');
    await expect(page.getByText('Secrets are locked')).toBeVisible();
    await expect(page.locator('table')).toHaveCount(0);
    // No way round the password: no Forgot password here either.
    await expect(page.getByRole('button', { name: 'Forgot password?' })).toHaveCount(0);

    await box.fill('wrong-password');
    await box.press('Enter');
    await expect(box).toHaveValue('');
    await expect(page.getByText('That password is not right')).toHaveCount(0);

    await box.fill(PASSWORD);
    await box.press('Enter');
    await expect(page.locator('.secrets-lock')).toHaveCount(0);
    await expect(page.locator('.secrets-lock__open')).toBeVisible();
  } finally {
    await app.close();
  }
});

test("the toolbar's lock covers the app with the login screen until the password is given", async () => {
  const app = await launch(userDataDir);
  try {
    const gate = await findGate(app);
    const box = gate.locator('.password-box__input');
    await box.fill(PASSWORD);
    await box.press('Enter');
    await box.fill(PASSWORD);
    await box.press('Enter');
    const chrome = await findChromeWindow(app);
    await expect.poll(() => app.windows().some((page) => page.url().includes('/setup.html'))).toBe(false);

    await chrome.getByRole('button', { name: 'Lock', exact: true }).click();
    const cover = await findGate(app);
    const coverBox = cover.locator('.password-box__input');
    await expect(coverBox).toHaveAttribute('aria-label', 'Enter Password');
    expect(await app.evaluate(({ Menu }) => Menu.getApplicationMenu() === null)).toBe(true);

    await coverBox.fill('wrong-password');
    await coverBox.press('Enter');
    await expect(coverBox).toHaveValue('');
    await expect(cover.getByText('That password is not right')).toHaveCount(0);
    await coverBox.fill(PASSWORD);
    await coverBox.press('Enter');
    await expect.poll(() => app.windows().some((page) => page.url().includes('/setup.html'))).toBe(false);
    expect(await app.evaluate(({ Menu }) => Menu.getApplicationMenu() !== null)).toBe(true);
  } finally {
    await app.close();
  }
});
