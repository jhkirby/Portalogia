// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { SecretStore, type SecretCipher } from '../../src/main/browser/SecretStore';
import { isFillableOrigin, isSamePage, secretOriginOf, secretPathOf, secretSourceOf } from '../../src/shared/secrets';
import { writePrivateText } from '../../src/main/platform/privateClipboard';

/** A stand-in for `safeStorage`: reversible, and visibly not the plain text, so a test can tell nothing was left in the clear. */
function fakeCipher(available = true): SecretCipher {
  return {
    isAvailable: () => available,
    encrypt: (plainText) => Buffer.from(Buffer.from(plainText, 'utf-8').toString('base64').split('').reverse().join('')),
    decrypt: (data) => Buffer.from(data.toString().split('').reverse().join(''), 'base64').toString('utf-8'),
  };
}

/** A fresh directory for one test's secrets file, removed afterwards. */
function scratchFile(): { readonly path: string; readonly cleanup: () => void } {
  const directory = mkdtempSync(join(tmpdir(), 'portalogia-secrets-'));
  return { path: join(directory, 'secrets.json'), cleanup: () => rmSync(directory, { recursive: true, force: true }) };
}

const LOGIN = 'https://accounts.example.com/login?next=%2Fhome#top';

test.describe('secret helpers', () => {
  test('a source is the page without its query or fragment; only web pages have one', () => {
    expect(secretSourceOf(LOGIN)).toBe('https://accounts.example.com/login');
    expect(secretSourceOf('file:///C:/notes.md')).toBeNull();
    expect(secretSourceOf('portalogia://home')).toBeNull();
    expect(secretSourceOf('not a url')).toBeNull();
    expect(secretOriginOf('https://accounts.example.com/login')).toBe('https://accounts.example.com');
  });

  test('pages match by origin and path, ignoring a trailing slash', () => {
    expect(secretPathOf('/login/')).toBe('/login');
    expect(secretPathOf('/')).toBe('/');
    expect(secretPathOf('')).toBe('/');
    expect(isSamePage('https://example.com/login', 'https://example.com/login/')).toBe(true);
    expect(isSamePage('https://example.com/login', 'https://example.com/login/extra')).toBe(false);
    expect(isSamePage('https://example.com/login', 'https://example.com:8443/login')).toBe(false);
    expect(isSamePage('https://example.com/', 'https://example.com')).toBe(true);
    expect(isSamePage('not a url', 'https://example.com/')).toBe(false);
  });

  test('only https pages are filled, and plain http only on this computer', () => {
    expect(isFillableOrigin('https://example.com')).toBe(true);
    expect(isFillableOrigin('http://example.com')).toBe(false);
    expect(isFillableOrigin('http://192.168.1.1')).toBe(false);
    // A name that only starts like a loopback one is another site.
    expect(isFillableOrigin('http://localhost.example.com')).toBe(false);
    expect(isFillableOrigin('http://127.0.0.1.example.com')).toBe(false);
    expect(isFillableOrigin('http://localhost:5173')).toBe(true);
    expect(isFillableOrigin('http://127.0.0.1:8080')).toBe(true);
    expect(isFillableOrigin('http://[::1]:8080')).toBe(true);
    expect(isFillableOrigin('ftp://example.com')).toBe(false);
    expect(isFillableOrigin('not an origin')).toBe(false);
  });
});

test.describe('private clipboard copy', () => {
  test('on Windows the secret goes to the helper on standard input, never on its command line', async () => {
    const calls: { args: readonly string[]; input: string }[] = [];
    const written: string[] = [];
    const ok = await writePrivateText('pässwörd', {
      platform: 'win32',
      runPowerShell: async (args, input) => {
        calls.push({ args, input });
        return true;
      },
      writeText: (text) => written.push(text),
    });
    expect(ok).toBe(true);
    expect(written).toEqual([]);
    expect(Buffer.from(calls[0]!.input, 'base64').toString('utf-8')).toBe('pässwörd');
    const script = Buffer.from(calls[0]!.args.at(-1)!, 'base64').toString('utf16le');
    expect(script).toContain('CanIncludeInClipboardHistory');
    expect(script).toContain('CanUploadToCloudClipboard');
    expect(script).toContain('ExcludeClipboardContentFromMonitorProcessing');
    expect(calls[0]!.args.join(' ')).not.toContain('pässwörd');
    expect(script).not.toContain('pässwörd');
  });

  test('if the helper fails, or off Windows, it is copied the ordinary way', async () => {
    const written: string[] = [];
    const writeText = (text: string): number => written.push(text);
    expect(await writePrivateText('a', { platform: 'win32', runPowerShell: async () => false, writeText })).toBe(false);
    expect(await writePrivateText('b', { platform: 'linux', runPowerShell: async () => true, writeText })).toBe(false);
    expect(written).toEqual(['a', 'b']);
  });
});

test.describe('SecretStore', () => {
  test('saves secrets encrypted, and reads them back on the next start', () => {
    const file = scratchFile();
    try {
      const store = new SecretStore(file.path, fakeCipher());
      expect(store.add('example.com, Username', LOGIN, 'input[name="email"]', 'ada@example.com')).toEqual({ ok: true });
      expect(store.add('example.com, Password', LOGIN, 'input[type="password"]', 'hunter2!')).toEqual({ ok: true });
      const onDisk = readFileSync(file.path, 'utf-8');
      expect(onDisk).not.toContain('hunter2!');
      expect(onDisk).not.toContain('ada@example.com');

      const reopened = new SecretStore(file.path, fakeCipher());
      expect(reopened.list().map(({ name, source, element, secret }) => ({ name, source, element, secret }))).toEqual([
        { name: 'example.com, Username', source: 'https://accounts.example.com/login', element: 'input[name="email"]', secret: 'ada@example.com' },
        { name: 'example.com, Password', source: 'https://accounts.example.com/login', element: 'input[type="password"]', secret: 'hunter2!' },
      ]);
    } finally {
      file.cleanup();
    }
  });

  test('fills only the page it was saved for: same origin and path', () => {
    const file = scratchFile();
    try {
      const store = new SecretStore(file.path, fakeCipher());
      store.add('Password', LOGIN, '#pw', 'hunter2!');
      expect(store.forPage('https://accounts.example.com/login')).toHaveLength(1);
      expect(store.forPage('https://accounts.example.com/login/')).toHaveLength(1);
      expect(store.forPage('https://accounts.example.com/profile')).toHaveLength(0);
      expect(store.forPage('https://accounts.example.com/')).toHaveLength(0);
      expect(store.forPage('http://accounts.example.com/login')).toHaveLength(0);
      expect(store.forPage('https://example.com/login')).toHaveLength(0);
    } finally {
      file.cleanup();
    }
  });

  test('a secret learns the kind of box it was first filled into, and keeps it', () => {
    const file = scratchFile();
    try {
      const store = new SecretStore(file.path, fakeCipher());
      store.add('Password', LOGIN, '#pw', 'hunter2!');
      const id = store.list()[0]!.id;
      expect(store.list()[0]!.box).toBeNull();
      expect(store.learnBox(id, 'password')).toBe(true);
      // Never relearned: a page can't later turn a password into a plain text box's secret.
      expect(store.learnBox(id, 'text')).toBe(false);
      expect(new SecretStore(file.path, fakeCipher()).list()[0]!.box).toBe('password');
      expect(store.learnBox('missing', 'text')).toBe(false);
    } finally {
      file.cleanup();
    }
  });

  test('an edit is refused over a blank name, a source that is not a web page, or an empty secret', () => {
    const file = scratchFile();
    try {
      const store = new SecretStore(file.path, fakeCipher());
      store.add('Password', LOGIN, '#pw', 'hunter2!');
      const id = store.list()[0]!.id;
      expect(store.update(id, '  ', LOGIN, 'x')).toMatchObject({ ok: false, field: 'name' });
      expect(store.update(id, 'Name', 'javascript:alert(1)', 'x')).toMatchObject({ ok: false, field: 'source' });
      expect(store.update(id, 'Name', LOGIN, '')).toMatchObject({ ok: false, field: 'secret' });
      expect(store.update('missing', 'Name', LOGIN, 'x')).toMatchObject({ ok: false });
      expect(store.update(id, ' Work ', 'https://example.org/in?x=1', 'new')).toEqual({ ok: true });
      expect(store.find(id)).toMatchObject({ name: 'Work', source: 'https://example.org/in', secret: 'new' });
    } finally {
      file.cleanup();
    }
  });

  test('a secret added by hand needs all four fields, and is kept as a row of its own', () => {
    const file = scratchFile();
    try {
      const store = new SecretStore(file.path, fakeCipher());
      store.add('Saved', LOGIN, '#pw', 'first');
      expect(store.add('', LOGIN, '#pw', 'x')).toMatchObject({ ok: false, field: 'name' });
      expect(store.add('Name', 'ftp://example.com', '#pw', 'x')).toMatchObject({ ok: false, field: 'source' });
      expect(store.add('Name', LOGIN, '   ', 'x')).toMatchObject({ ok: false, field: 'element' });
      expect(store.add('Name', LOGIN, '#pw', '')).toMatchObject({ ok: false, field: 'secret' });
      // Same site and box as the first: added beside it, not over it.
      expect(store.add(' Second account ', LOGIN, ' #pw ', 'second')).toEqual({ ok: true });
      const reopened = new SecretStore(file.path, fakeCipher());
      expect(reopened.list()).toHaveLength(2);
      expect(reopened.list()[1]).toMatchObject({
        name: 'Second account',
        source: 'https://accounts.example.com/login',
        element: '#pw',
        secret: 'second',
      });
    } finally {
      file.cleanup();
    }
  });

  test('a secret switched off stays saved but is left out of every fill, and back on it fills again', () => {
    const file = scratchFile();
    try {
      const store = new SecretStore(file.path, fakeCipher());
      store.add('Password', LOGIN, '#pw', 'hunter2!');
      const id = store.list()[0]!.id;
      expect(store.list()[0]!.fill).toBe(true);
      expect(store.setFill(id, false)).toBe(true);
      expect(store.forPage(LOGIN)).toHaveLength(0);
      // Kept off across a restart, and still listed.
      const reopened = new SecretStore(file.path, fakeCipher());
      expect(reopened.list()[0]).toMatchObject({ id, fill: false, secret: 'hunter2!' });
      expect(reopened.setFill(id, false)).toBe(false);
      expect(reopened.setFill('missing', true)).toBe(false);
      expect(reopened.setFill(id, true)).toBe(true);
      expect(reopened.forPage(LOGIN)).toHaveLength(1);
    } finally {
      file.cleanup();
    }
  });

  test('a file saved before filling could be switched off fills every secret in it', () => {
    const file = scratchFile();
    try {
      const cipher = fakeCipher();
      const old = [{ id: 'a', name: 'Password', source: 'https://accounts.example.com/login', element: '#pw', secret: 'x' }];
      writeFileSync(file.path, JSON.stringify({ version: 1, data: cipher.encrypt(JSON.stringify(old)).toString('base64') }));
      const store = new SecretStore(file.path, cipher);
      expect(store.list()[0]!.fill).toBe(true);
      expect(store.forPage(LOGIN)).toHaveLength(1);
    } finally {
      file.cleanup();
    }
  });

  test('deletes a secret', () => {
    const file = scratchFile();
    try {
      const store = new SecretStore(file.path, fakeCipher());
      store.add('Password', LOGIN, '#pw', 'hunter2!');
      expect(store.remove(store.list()[0]!.id)).toBe(true);
      expect(new SecretStore(file.path, fakeCipher()).list()).toEqual([]);
      expect(store.remove('missing')).toBe(false);
    } finally {
      file.cleanup();
    }
  });

  test('without encryption nothing is saved, and nothing is written in the clear', () => {
    const file = scratchFile();
    try {
      const store = new SecretStore(file.path, fakeCipher(false));
      expect(store.canSave()).toBe(false);
      expect(store.add('Password', LOGIN, '#pw', 'hunter2!')).toMatchObject({ ok: false });
      expect(() => readFileSync(file.path)).toThrow();
    } finally {
      file.cleanup();
    }
  });

  test('a file that cannot be read is left alone, never saved over', () => {
    const file = scratchFile();
    try {
      writeFileSync(file.path, JSON.stringify({ version: 1, data: 'not what the cipher wrote' }));
      const store = new SecretStore(file.path, {
        ...fakeCipher(),
        decrypt: () => {
          throw new Error('belongs to another user');
        },
      });
      expect(store.canSave()).toBe(false);
      expect(store.add('Password', LOGIN, '#pw', 'hunter2!')).toMatchObject({ ok: false });
      expect(readFileSync(file.path, 'utf-8')).toContain('not what the cipher wrote');
    } finally {
      file.cleanup();
    }
  });
});
