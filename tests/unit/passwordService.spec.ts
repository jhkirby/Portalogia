// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { SecretStore, type SecretCipher } from '../../src/main/browser/SecretStore';
import type { KdfParams } from '../../src/main/browser/PasswordSeal';
import { PasswordService } from '../../src/main/security/PasswordService';
import { checkPassword, clampPassword, passwordLength, ruleMessage } from '../../src/shared/passwordRules';

// The app password's rules, and the service that sets, changes, checks and erases it.

const FAST: KdfParams = { N: 2 ** 10, r: 8, p: 1 };
const cipher: SecretCipher = {
  isAvailable: () => true,
  encrypt: (plainText) => Buffer.from(plainText, 'utf-8').reverse(),
  decrypt: (data) => Buffer.from(data).reverse().toString('utf-8'),
};

const GOOD = 'correct-horse';
const OTHER = 'battery-staple';

let dir: string;
let file: string;

test.beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'portalogia-password-'));
  file = join(dir, 'secrets.json');
});

test.afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function service(now: () => number = Date.now): { store: SecretStore; passwords: PasswordService } {
  const store = new SecretStore(file, cipher, FAST);
  return { store, passwords: new PasswordService(store, now) };
}

test.describe('the rules', () => {
  test('8 to 30 characters', () => {
    expect(checkPassword('a'.repeat(7)).missed).toEqual(['min']);
    expect(checkPassword('a'.repeat(8)).valid).toBe(true);
    expect(checkPassword('a'.repeat(30)).valid).toBe(true);
    expect(checkPassword('a'.repeat(31)).missed).toEqual(['max']);
  });

  test('no spaces of any kind', () => {
    for (const space of [' ', '\t', '\u00a0', '\u3000']) {
      expect(checkPassword(`abcd${space}efgh`).missed).toEqual(['spaces']);
    }
    expect(ruleMessage(checkPassword('a b'))).toBe('At least 8 characters · No spaces');
  });

  test('any other character, each counted once', () => {
    expect(passwordLength('😀😀😀😀')).toBe(4);
    expect(checkPassword('😀😀😀😀😀😀😀').missed).toEqual(['min']);
    expect(checkPassword('пароль-ключ').valid).toBe(true);
    expect(checkPassword('密码密码密码密码').valid).toBe(true);
    expect(passwordLength(clampPassword('😀'.repeat(40)))).toBe(30);
    expect(clampPassword('short')).toBe('short');
  });
});

test.describe('the service', () => {
  test('the first password is set only once, and only when valid', async () => {
    const { passwords } = service();
    expect(await passwords.set('short')).toMatchObject({ ok: false });
    expect(await passwords.set('has space!')).toMatchObject({ ok: false });
    expect(passwords.state()).toEqual({ hasPassword: false, locked: false });
    expect(await passwords.set(GOOD)).toEqual({ ok: true });
    expect(passwords.state()).toEqual({ hasPassword: true, locked: false });
    expect(await passwords.set(OTHER)).toMatchObject({ ok: false, message: 'A password is already set' });
  });

  test('unlocking needs the password; a new store starts locked', async () => {
    await service().passwords.set(GOOD);
    const { passwords } = service();
    expect(passwords.state().locked).toBe(true);
    expect(await passwords.unlock(OTHER)).toMatchObject({ ok: false });
    expect(passwords.state().locked).toBe(true);
    expect(await passwords.unlock(GOOD)).toEqual({ ok: true });
    expect(passwords.state().locked).toBe(false);
  });

  test('changing needs the current password, locked or not', async () => {
    const { passwords } = service();
    await passwords.set(GOOD);
    expect(await passwords.change(OTHER, 'new-password')).toMatchObject({ ok: false });
    expect(await passwords.change(GOOD, 'bad pw')).toMatchObject({ ok: false });
    expect(await passwords.change(GOOD, 'new-password')).toEqual({ ok: true });
    const reopened = service().passwords;
    expect(await reopened.unlock(GOOD)).toMatchObject({ ok: false });
    expect(await reopened.change('new-password', OTHER)).toEqual({ ok: true });
    expect(reopened.state()).toEqual({ hasPassword: true, locked: false });
  });

  test('checking the current password changes nothing', async () => {
    const { store, passwords } = service();
    await passwords.set(GOOD);
    expect(await store.verifyPassword(GOOD)).toBe(true);
    expect(await store.verifyPassword(OTHER)).toBe(false);
    passwords.lock();
    expect(await store.verifyPassword(GOOD)).toBe(true);
    expect(store.isLocked()).toBe(true);
  });

  test('after three wrong guesses each further one waits, doubling, and a right one clears it', async () => {
    await service().passwords.set(GOOD);
    let clock = 1_000_000;
    const { passwords } = service(() => clock);
    expect(await passwords.unlock('wrong-1')).not.toHaveProperty('retryInMs');
    expect(await passwords.unlock('wrong-2')).not.toHaveProperty('retryInMs');
    expect(await passwords.unlock('wrong-3')).toMatchObject({ retryInMs: 1000 });
    // During the wait even the right password isn't tried.
    expect(await passwords.unlock(GOOD)).toMatchObject({ ok: false, retryInMs: 1000 });
    clock += 1000;
    expect(await passwords.unlock('wrong-4')).toMatchObject({ retryInMs: 2000 });
    clock += 2000;
    expect(await passwords.unlock(GOOD)).toEqual({ ok: true });
    passwords.lock();
    expect(await passwords.unlock('wrong-again')).not.toHaveProperty('retryInMs');
  });

  test('the wait stops at 30 seconds', async () => {
    await service().passwords.set(GOOD);
    let clock = 0;
    const { passwords } = service(() => clock);
    let last = 0;
    for (let i = 0; i < 12; i += 1) {
      const result = await passwords.unlock(`wrong-${i}`);
      last = 'retryInMs' in result ? (result.retryInMs ?? 0) : 0;
      clock += 60_000;
    }
    expect(last).toBe(30_000);
  });
});
