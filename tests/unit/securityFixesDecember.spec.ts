// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-17

import { test, expect } from '@playwright/test';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { findBacklinks } from '../../src/main/browser/MarkdownVault';
import { parseEntries } from '../../src/main/browser/parseEntries';
import { publicOnlyFetch, publicOnlyLookup } from '../../src/main/net/publicOnlyFetch';
import { findProgram } from '../../src/main/platform/findProgram';
import { downloadImage, suggestedImageName } from '../../src/main/search/imageDownload';

test.describe('findProgram (SEC-004)', () => {
  const files = new Set(['C:\\Tools\\python.exe', 'C:\\Notes\\python.exe', 'D:\\Go\\bin\\go.exe']);
  const isFile = (path: string): boolean => files.has(path);

  test('finds a program only in absolute PATH folders, never the current one', () => {
    const env = { Path: '.;notes;C:\\Tools;D:\\Go\\bin' };
    expect(findProgram('python', env, 'win32', isFile)).toBe('C:\\Tools\\python.exe');
    expect(findProgram('go', env, 'win32', isFile)).toBe('D:\\Go\\bin\\go.exe');
    expect(findProgram('ruby', env, 'win32', isFile)).toBeNull();
  });

  test('a program found only beside the note is not found', () => {
    expect(findProgram('python', { PATH: '.;C:\\Notes\\..\\Elsewhere' }, 'win32', isFile)).toBeNull();
  });

  test('a full path is used as it is', () => {
    expect(findProgram('C:\\Windows\\System32\\cmd.exe', {}, 'win32', isFile)).toBe('C:\\Windows\\System32\\cmd.exe');
  });
});

test.describe('parseEntries (SEC-016)', () => {
  test('one bad entry is dropped, not the whole list', () => {
    const schema = z.object({ id: z.string(), color: z.number().int().min(0).max(255) });
    const raw = [{ id: 'a', color: 1 }, { id: 'b', color: 999 }, { id: 'c', color: 3 }];
    expect(parseEntries(schema, raw).map((entry) => entry.id)).toEqual(['a', 'c']);
    expect(parseEntries(schema, { not: 'a list' })).toEqual([]);
  });
});

test.describe('image downloads (SEC-021)', () => {
  test('a server can\'t suggest a program\'s name', () => {
    expect(suggestedImageName('https://img.example.com/photo.exe', 'Photo')).toBe('Photo');
    expect(suggestedImageName('https://img.example.com/cat.jpeg', 'Cat')).toBe('cat.jpeg');
  });

  test('a saved image gets an image extension and is marked as from the internet', async () => {
    const marked: string[] = [];
    const result = await downloadImage('https://img.example.com/cat', 'Cat', {
      defaultFolder: 'C:/pics',
      chooseSavePath: async () => 'C:/pics/cat.exe',
      fetchImage: async () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } }),
      writeFile: async () => undefined,
      markDownloaded: async (path, url) => {
        marked.push(`${path} ${url}`);
      },
    });
    expect(result).toEqual({ ok: true, path: 'C:/pics/cat.exe.png' });
    expect(marked).toEqual(['C:/pics/cat.exe.png https://img.example.com/cat']);
  });
});

test.describe('publicOnlyFetch (SEC-019)', () => {
  const lookUp = (resolveTo: string[]): Promise<{ error: Error | null; address: unknown }> =>
    new Promise((resolve) => {
      const lookup = publicOnlyLookup(async () => resolveTo) as unknown as (
        host: string,
        options: object,
        callback: (error: Error | null, address: unknown) => void,
      ) => void;
      lookup('rebind.example', {}, (error, address) => resolve({ error, address }));
    });

  test('the connection\'s own lookup refuses a private address and passes a public one', async () => {
    expect((await lookUp(['10.0.0.5'])).error).not.toBeNull();
    expect((await lookUp(['93.184.216.34', '127.0.0.1'])).error).not.toBeNull();
    expect(await lookUp(['93.184.216.34'])).toEqual({ error: null, address: '93.184.216.34' });
  });

  test('a request to this computer is refused before it connects', async () => {
    await expect(publicOnlyFetch('https://localhost:9/')).rejects.toThrow(/not a public address/);
  });
});

test.describe('findBacklinks (SEC-007)', () => {
  let vault: string;
  test.beforeAll(async () => {
    vault = await mkdtemp(join(tmpdir(), 'portalogia-backlinks-'));
    await mkdir(join(vault, '.obsidian'));
    await writeFile(join(vault, 'target.md'), '# Target');
    await writeFile(join(vault, 'linker.md'), 'See [the target](target.md#top).');
    await writeFile(join(vault, 'plain.md'), 'And [again](./target.md).');
    // A link left open again and again: the old pattern took seconds on far less.
    await writeFile(join(vault, 'crafted.md'), '](a'.repeat(400_000));
  });
  test.afterAll(async () => {
    await rm(vault, { recursive: true, force: true });
  });

  test('a crafted note doesn\'t stall the search, and real links are still found', async () => {
    const started = Date.now();
    const found = await findBacklinks(join(vault, 'target.md'));
    expect(Date.now() - started).toBeLessThan(2000);
    expect(found.map((backlink) => backlink.target).sort()).toEqual(['linker.md', 'plain.md']);
  });
});
