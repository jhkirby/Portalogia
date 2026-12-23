// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { SecretStore, type SecretCipher } from '../../src/main/browser/SecretStore';
import {
  DEFAULT_KDF,
  newSealKey,
  openWithKey,
  openWithPassword,
  seal,
  sealSchema,
  type KdfParams,
} from '../../src/main/browser/PasswordSeal';

// The secrets sealed with a password inside their DPAPI layer (SEC-014).

/** Cheap enough for tests; the real cost is checked once, below. */
const FAST: KdfParams = { N: 2 ** 10, r: 8, p: 1 };

const LOGIN = 'https://accounts.example.com/login';
const VALUE = 'correct-horse-battery';

/** A stand-in for DPAPI that anyone can undo, as DPAPI can for any program of the same user. */
const dpapi: SecretCipher = {
  isAvailable: () => true,
  encrypt: (plainText) => Buffer.from(plainText, 'utf-8').reverse(),
  decrypt: (data) => Buffer.from(data).reverse().toString('utf-8'),
};

/** What a program running as the user would see: the file with its DPAPI layer taken off. */
function underDpapi(path: string): { version: number; inner: string } {
  const file = JSON.parse(readFileSync(path, 'utf-8')) as { version: number; data: string };
  return { version: file.version, inner: dpapi.decrypt(Buffer.from(file.data, 'base64')) };
}

function scratchFile(): { readonly path: string; readonly cleanup: () => void } {
  const directory = mkdtempSync(join(tmpdir(), 'portalogia-secret-password-'));
  return { path: join(directory, 'secrets.json'), cleanup: () => rmSync(directory, { recursive: true, force: true }) };
}

test.describe('password seal', () => {
  test('opens with its password only, and refuses any change to it', async () => {
    const key = await newSealKey('pass word', FAST);
    const sealed = seal(key, 'the list');
    expect((await openWithPassword('pass word', sealed))?.text).toBe('the list');
    expect(await openWithPassword('pass wore', sealed)).toBeNull();
    expect(await openWithPassword('', sealed)).toBeNull();

    const flip = (base64: string): string => {
      const bytes = Buffer.from(base64, 'base64');
      bytes[0] = bytes[0]! ^ 1;
      return bytes.toString('base64');
    };
    expect(openWithKey(key, { ...sealed, data: flip(sealed.data) })).toBeNull();
    expect(openWithKey(key, { ...sealed, tag: flip(sealed.tag) })).toBeNull();
    expect(openWithKey(key, { ...sealed, iv: flip(sealed.iv) })).toBeNull();
    // Another salt makes another key from the same password.
    expect(await openWithPassword('pass word', { ...sealed, kdf: { ...sealed.kdf, salt: flip(sealed.kdf.salt) } })).toBeNull();
  });

  test('the same password and text never seal alike', async () => {
    const one = seal(await newSealKey('pw', FAST), 'same');
    const two = seal(await newSealKey('pw', FAST), 'same');
    expect(one.kdf.salt).not.toBe(two.kdf.salt);
    expect(one.data).not.toBe(two.data);
    const key = await newSealKey('pw', FAST);
    expect(seal(key, 'same').iv).not.toBe(seal(key, 'same').iv);
  });

  test('a seal from disk may not ask for an unbounded cost', async () => {
    const sealed = seal(await newSealKey('pw', FAST), 'x');
    expect(sealSchema.safeParse(sealed).success).toBe(true);
    expect(sealSchema.safeParse({ ...sealed, kdf: { ...sealed.kdf, N: 2 ** 24 } }).success).toBe(false);
    expect(sealSchema.safeParse({ ...sealed, kdf: { ...sealed.kdf, N: 1000 } }).success).toBe(false);
    expect(sealSchema.safeParse({ ...sealed, kdf: { ...sealed.kdf, r: 64 } }).success).toBe(false);
    expect(sealSchema.safeParse({ ...sealed, kdf: { ...sealed.kdf, name: 'pbkdf2' } }).success).toBe(false);
  });

  test('the real cost derives within its memory limit', async () => {
    const started = Date.now();
    const key = await newSealKey('pw', DEFAULT_KDF);
    expect(key.key).toHaveLength(32);
    expect(openWithKey(key, seal(key, 'x'))).toBe('x');
    expect(Date.now() - started).toBeLessThan(10_000);
  });
});

test.describe('secret store with a password', () => {
  test('without a password the file is as before, and a program of the same user can read it', () => {
    const file = scratchFile();
    try {
      const store = new SecretStore(file.path, dpapi, FAST);
      expect(store.add('Password', LOGIN, '#pw', VALUE)).toEqual({ ok: true });
      expect(store.hasPassword()).toBe(false);
      expect(underDpapi(file.path)).toMatchObject({ version: 1 });
      expect(underDpapi(file.path).inner).toContain(VALUE);
    } finally {
      file.cleanup();
    }
  });

  test('with one, the value is out of reach under DPAPI, and a fresh start is locked with nothing to fill', async () => {
    const file = scratchFile();
    try {
      const store = new SecretStore(file.path, dpapi, FAST);
      store.add('Password', LOGIN, '#pw', VALUE);
      expect(await store.setPassword('open sesame')).toBe(true);
      expect(store.isLocked()).toBe(false);
      const { version, inner } = underDpapi(file.path);
      expect(version).toBe(2);
      expect(inner).not.toContain(VALUE);
      expect(inner).not.toContain('Password');
      expect(sealSchema.safeParse(JSON.parse(inner)).success).toBe(true);

      const reopened = new SecretStore(file.path, dpapi, FAST);
      expect(reopened.hasPassword()).toBe(true);
      expect(reopened.isLocked()).toBe(true);
      expect(reopened.list()).toEqual([]);
      expect(reopened.forPage(LOGIN)).toEqual([]);
      expect(reopened.canSave()).toBe(false);
      // Said as it is, not as "can't be saved on this computer", nor (for a secret it can't see) "no longer exists".
      const locked = { ok: false, field: 'secret', message: 'Secrets are locked: unlock them to make changes' };
      expect(reopened.add('Other', LOGIN, '#u', 'x')).toEqual(locked);
      expect(reopened.add('', '', '', '')).toEqual(locked);
      expect(reopened.update(store.list()[0]!.id, 'Renamed', LOGIN, 'y')).toEqual(locked);
      expect(await reopened.setPassword('take over')).toBe(false);
      expect(reopened.removePassword()).toBe(false);
      // Nothing written while locked.
      expect(underDpapi(file.path).inner).toBe(inner);
    } finally {
      file.cleanup();
    }
  });

  test('unlocks with the password only, and saves sealed while unlocked', async () => {
    const file = scratchFile();
    try {
      const store = new SecretStore(file.path, dpapi, FAST);
      store.add('Password', LOGIN, '#pw', VALUE);
      await store.setPassword('open sesame');

      const reopened = new SecretStore(file.path, dpapi, FAST);
      expect(await reopened.unlock('open sesam')).toBe(false);
      expect(reopened.isLocked()).toBe(true);
      expect(await reopened.unlock('open sesame')).toBe(true);
      expect(reopened.list().map((secret) => secret.secret)).toEqual([VALUE]);
      expect(reopened.forPage(LOGIN)).toHaveLength(1);

      expect(reopened.add('Username', LOGIN, '#user', 'someone')).toEqual({ ok: true });
      expect(underDpapi(file.path)).toMatchObject({ version: 2 });
      expect(underDpapi(file.path).inner).not.toContain('someone');
      const third = new SecretStore(file.path, dpapi, FAST);
      await third.unlock('open sesame');
      expect(third.list().map((secret) => secret.name)).toEqual(['Password', 'Username']);
    } finally {
      file.cleanup();
    }
  });

  test('locking forgets the secrets until the password is given again', async () => {
    const file = scratchFile();
    try {
      const store = new SecretStore(file.path, dpapi, FAST);
      store.add('Password', LOGIN, '#pw', VALUE);
      await store.setPassword('open sesame');
      store.lock();
      expect(store.isLocked()).toBe(true);
      expect(store.list()).toEqual([]);
      expect(store.setFill(store.list()[0]?.id ?? 'none', false)).toBe(false);
      expect(await store.unlock('wrong')).toBe(false);
      expect(await store.unlock('open sesame')).toBe(true);
      expect(store.list()).toHaveLength(1);
    } finally {
      file.cleanup();
    }
  });

  test('a new password replaces the old one, and taking it off goes back to DPAPI alone', async () => {
    const file = scratchFile();
    try {
      const store = new SecretStore(file.path, dpapi, FAST);
      store.add('Password', LOGIN, '#pw', VALUE);
      await store.setPassword('first');
      expect(await store.setPassword('second')).toBe(true);
      const reopened = new SecretStore(file.path, dpapi, FAST);
      expect(await reopened.unlock('first')).toBe(false);
      expect(await reopened.unlock('second')).toBe(true);

      expect(reopened.removePassword()).toBe(true);
      expect(underDpapi(file.path)).toMatchObject({ version: 1 });
      const plain = new SecretStore(file.path, dpapi, FAST);
      expect(plain.isLocked()).toBe(false);
      expect(plain.list()).toHaveLength(1);
    } finally {
      file.cleanup();
    }
  });

  test('an empty password is refused, and two unlocks at once both end unlocked with one key', async () => {
    const file = scratchFile();
    try {
      const store = new SecretStore(file.path, dpapi, FAST);
      store.add('Password', LOGIN, '#pw', VALUE);
      expect(await store.setPassword('')).toBe(false);
      expect(store.hasPassword()).toBe(false);
      await store.setPassword('open sesame');

      const reopened = new SecretStore(file.path, dpapi, FAST);
      expect(await Promise.all([reopened.unlock('open sesame'), reopened.unlock('open sesame')])).toEqual([true, true]);
      expect(reopened.add('Username', LOGIN, '#user', 'someone')).toEqual({ ok: true });
      const check = new SecretStore(file.path, dpapi, FAST);
      expect(await check.unlock('open sesame')).toBe(true);
      expect(check.list()).toHaveLength(2);
    } finally {
      file.cleanup();
    }
  });
});
