// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { isAppPageAddress, resolveAppPageFile, serveAppPage } from '../../src/main/protocol/appPageFiles';

// The app's own pages are served from the built pages' folder and nothing else (SEC-006: they no longer load as
// `file:`, whose extra rights the packaged build turns off).

/** A scratch built-pages folder, `renderer/`, with `secret.txt` beside it. */
function scratchRenderer(): { readonly dir: string; readonly cleanup: () => void } {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'portalogia-app-pages-')));
  const dir = join(root, 'renderer');
  mkdirSync(join(dir, 'assets'), { recursive: true });
  writeFileSync(join(dir, 'index.html'), '<p>window</p>');
  writeFileSync(join(dir, 'assets', 'main.js'), 'export {}');
  writeFileSync(join(dir, 'assets', 'worker.mjs'), 'export {}');
  writeFileSync(join(dir, 'assets', 'face.woff2'), 'font');
  writeFileSync(join(dir, 'notes.exe'), 'MZ');
  writeFileSync(join(root, 'secret.txt'), 'not a page');
  return { dir, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

test.describe('app pages', () => {
  test('only the app scheme’s one host counts as an app page', () => {
    expect(isAppPageAddress('portalogia-app://app')).toBe(true);
    expect(isAppPageAddress('portalogia-app://app/markdown.html?id=3')).toBe(true);
    for (const url of ['portalogia-app://other/', 'portalogia-local://app/', 'https://app/', 'file:///C:/app', '']) {
      expect(isAppPageAddress(url), url).toBe(false);
    }
  });

  test('a page or asset of the app resolves inside the built pages’ folder', () => {
    const { dir, cleanup } = scratchRenderer();
    try {
      expect(resolveAppPageFile('portalogia-app://app/index.html', dir)).toBe(join(dir, 'index.html'));
      expect(resolveAppPageFile('portalogia-app://app/assets/main.js?v=1#x', dir)).toBe(join(dir, 'assets', 'main.js'));
    } finally {
      cleanup();
    }
  });

  test('nothing outside the folder, on another host or scheme, or written to climb out, resolves', () => {
    const { dir, cleanup } = scratchRenderer();
    try {
      // A `..` segment, plain or as `%2e%2e`, is taken out by URL parsing itself: it stays inside the folder.
      for (const url of ['portalogia-app://app/../secret.txt', 'portalogia-app://app/%2e%2e/secret.txt']) {
        expect(resolveAppPageFile(url, dir), url).toBe(join(dir, 'secret.txt'));
      }
      for (const url of [
        'portalogia-app://app/assets/%2e%2e%2f%2e%2e%2fsecret.txt',
        'portalogia-app://app/..%5Csecret.txt',
        'portalogia-app://app/C:%5CWindows%5Cwin.ini',
        'portalogia-app://app/index.html%00.js',
        'portalogia-app://app/%E0%A4%A',
        'portalogia-app://app/',
        'portalogia-app://other/index.html',
        'portalogia-local://app/index.html',
        'file:///C:/Windows/win.ini',
        'not a url',
      ]) {
        expect(resolveAppPageFile(url, dir), url).toBeNull();
      }
    } finally {
      cleanup();
    }
  });

  test('files are served with their type and nosniff; an unknown type, a missing file or a stranger is a 404', async () => {
    const { dir, cleanup } = scratchRenderer();
    try {
      const page = await serveAppPage(new Request('portalogia-app://app/index.html'), dir);
      expect(page.status).toBe(200);
      expect(page.headers.get('content-type')).toBe('text/html; charset=utf-8');
      expect(page.headers.get('x-content-type-options')).toBe('nosniff');
      expect(await page.text()).toBe('<p>window</p>');
      expect((await serveAppPage(new Request('portalogia-app://app/assets/worker.mjs'), dir)).headers.get('content-type')).toContain(
        'text/javascript',
      );
      expect((await serveAppPage(new Request('portalogia-app://app/assets/face.woff2'), dir)).headers.get('content-type')).toBe('font/woff2');
      for (const url of ['portalogia-app://app/notes.exe', 'portalogia-app://app/missing.html', 'portalogia-app://app/../secret.txt']) {
        expect((await serveAppPage(new Request(url), dir)).status, url).toBe(404);
      }
    } finally {
      cleanup();
    }
  });
});
