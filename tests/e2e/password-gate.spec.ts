// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import { E2E_MAIN, e2eEnv, expect, findChromeWindow, test } from './fixtures';

// The password screen (settings.md): while no password is set the app shows only it, and with app login on it asks
// for the password at every start. These tests launch without the skip every other test has.

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PASSWORD = 'correct-horse';

function launch(userDataDir: string): Promise<ElectronApplication> {
  const env = e2eEnv();
  delete env['PORTALOGIA_TEST_SKIP_PASSWORD_GATE'];
  return electron.launch({ args: [join(ROOT_DIR, E2E_MAIN), `--user-data-dir=${userDataDir}`], cwd: ROOT_DIR, env });
}

async function findGate(app: ElectronApplication): Promise<Page> {
  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline) {
    const page = app.windows().find((candidate) => candidate.url().includes('/setup.html'));
    if (page) {
      await page.waitForLoadState('domcontentloaded');
      return page;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('The password screen never opened');
}

/** The one password box, whatever its step. */
function box(gate: Page) {
  return gate.locator('.password-box__input');
}

async function setPassword(gate: Page, first: string, second: string): Promise<void> {
  await expect(box(gate)).toHaveAttribute('aria-label', 'Set Password');
  await box(gate).fill(first);
  await box(gate).press('Enter');
  await expect(box(gate)).toHaveAttribute('aria-label', 'Retype Password');
  await box(gate).fill(second);
  await box(gate).press('Enter');
}

let userDataDir: string;

// Each test starts the app two or three times, and a password takes half a second to check.
test.describe.configure({ timeout: 120_000 });

test.beforeEach(() => {
  userDataDir = mkdtempSync(join(tmpdir(), 'portalogia-gate-'));
});

test.afterEach(() => {
  rmSync(userDataDir, { recursive: true, force: true });
});

test('a fresh profile shows only the setup screen until a password is set, then the app', async () => {
  const app = await launch(userDataDir);
  try {
    const gate = await findGate(app);
    await expect(gate.locator('.password-box__prompt')).toHaveText('Set Password');
    // Nothing of the app yet: no chrome window, no tab.
    await gate.waitForTimeout(500);
    expect(app.windows().map((page) => page.url()).filter((url) => !url.includes('/setup.html'))).toEqual([]);

    // Too short: the → button can't be pressed and Enter does nothing.
    await box(gate).fill('short');
    await expect(gate.getByRole('button', { name: 'Continue' })).toBeDisabled();
    await box(gate).press('Enter');
    await expect(box(gate)).toHaveAttribute('aria-label', 'Set Password');
    // A space isn't allowed either: it's dropped as it's typed.
    await box(gate).fill('has a space');
    await expect(box(gate)).toHaveValue('hasaspace');

    // Two that don't match go back to the first step, saying so.
    await setPassword(gate, PASSWORD, 'something-else');
    await expect(gate.getByText("The passwords didn't match. Start again.")).toBeVisible();
    await expect(box(gate)).toHaveAttribute('aria-label', 'Set Password');
    await expect(box(gate)).toHaveValue('');

    await setPassword(gate, PASSWORD, PASSWORD);
    const chrome = await findChromeWindow(app);
    await chrome.getByRole('tablist', { name: 'Open tabs' }).getByRole('tab').first().waitFor();
    await expect.poll(() => app.windows().some((page) => page.url().includes('/setup.html'))).toBe(false);
  } finally {
    await app.close();
  }

  // Set once: the next start goes straight to the app.
  const again = await launch(userDataDir);
  try {
    await findChromeWindow(again);
    expect(again.windows().some((page) => page.url().includes('/setup.html'))).toBe(false);
  } finally {
    await again.close();
  }
});

test('nothing can be pasted into the password box, and a new password takes no spaces', async () => {
  const app = await launch(userDataDir);
  try {
    const gate = await findGate(app);
    await app.evaluate(({ clipboard }) => clipboard.writeText('pasted-password'));
    await box(gate).focus();
    await gate.keyboard.press('Control+V');
    await gate.keyboard.press('Shift+Insert');
    await expect(box(gate)).toHaveValue('');
    // Set Password drops white space as it's typed; Retype Password takes it, so it says nothing of the rules.
    await box(gate).pressSequentially('ab cd ef gh');
    await expect(box(gate)).toHaveValue('abcdefgh');
    await box(gate).press('Enter');
    await expect(box(gate)).toHaveAttribute('aria-label', 'Retype Password');
    await box(gate).pressSequentially('ab cd');
    await expect(box(gate)).toHaveValue('ab cd');
    // Retyped, ← stands in place of → until it's an exact match.
    const submit = gate.getByRole('button', { name: 'Continue' });
    const back = gate.getByRole('button', { name: 'Back to Set Password' });
    await expect(submit).toHaveCount(0);
    await expect(back).toBeVisible();
    // The eye shows what's typed with one click and hides it with the next.
    await box(gate).hover();
    await gate.getByRole('button', { name: 'Show password' }).click();
    await expect(box(gate)).toHaveAttribute('type', 'text');
    await gate.getByRole('button', { name: 'Hide password' }).click();
    await expect(box(gate)).toHaveAttribute('type', 'password');
    await box(gate).fill('abcdefgh');
    await expect(submit).toBeEnabled();
    await expect(back).toHaveCount(0);
    // ← goes back to the first step, the box empty.
    await box(gate).fill('ab cd');
    await back.click();
    await expect(box(gate)).toHaveAttribute('aria-label', 'Set Password');
    await expect(box(gate)).toHaveValue('');
    await box(gate).fill('abcdefgh');
    await box(gate).press('Enter');
    await box(gate).fill('ab cd');
    // Escape takes the cursor out of the box; '/' puts it back, without typing a '/'.
    await gate.keyboard.press('Escape');
    await expect(box(gate)).not.toBeFocused();
    await gate.keyboard.press('/');
    await expect(box(gate)).toBeFocused();
    await expect(box(gate)).toHaveValue('ab cd');
  } finally {
    await app.close();
  }
});

test('with app login on, every start asks for the password, with no Forgot password there', async () => {
  const first = await launch(userDataDir);
  try {
    await setPassword(await findGate(first), PASSWORD, PASSWORD);
    await findChromeWindow(first);
  } finally {
    await first.close();
  }
  expect(existsSync(join(userDataDir, 'secrets.json'))).toBe(true);
  writeFileSync(join(userDataDir, 'settings.json'), JSON.stringify({ security: { appLogin: true } }));

  const second = await launch(userDataDir);
  try {
    const gate = await findGate(second);
    await expect(box(gate)).toHaveAttribute('aria-label', 'Enter Password');
    // Forgot password is only in a Secrets tab's unlock box.
    await expect(gate.getByRole('button', { name: 'Forgot password?' })).toHaveCount(0);
    // Given rather than chosen: no count of characters, and → waits only for something typed.
    await expect(gate.locator('.password-box__count')).toHaveCount(0);
    await expect(gate.getByRole('button', { name: 'Continue' })).toBeDisabled();
    await box(gate).fill('wrong-password');
    await box(gate).press('Enter');
    // Wrong: the box empties and asks again, with no message under it.
    await expect(box(gate)).toHaveValue('');
    await expect(gate.getByText('That password is not right')).toHaveCount(0);
    await box(gate).fill(PASSWORD);
    await box(gate).press('Enter');
    await findChromeWindow(second);
  } finally {
    await second.close();
  }

});
