// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { LocalPageFolders } from '../../src/main/protocol/localPages';
import { isLocalPageUrl, isNavigableUrl } from '../../src/shared/url';
import { isNetworkShareUrl } from '../../src/main/net/networkShare';

// A page opened from the computer reaches its own folder and nothing else (SEC-003).

/** A scratch tree: `site/` holds the page, `site/css/` a stylesheet, and `private.txt` sits beside `site/`. */
function scratchTree(): { readonly root: string; readonly page: string; readonly cleanup: () => void } {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'portalogia-local-')));
  mkdirSync(join(root, 'site', 'css'), { recursive: true });
  writeFileSync(join(root, 'site', 'page one.html'), '<p>page</p>');
  writeFileSync(join(root, 'site', 'css', 'style.css'), 'p {}');
  writeFileSync(join(root, 'private.txt'), 'not for the page');
  return { root, page: join(root, 'site', 'page one.html'), cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

test.describe('network shares (SEC-002)', () => {
  test('a file on another computer is one, however it is written', () => {
    for (const url of [
      'file://host/share/a.png',
      'FILE://HOST/share/a.png',
      'file:////host/share/a.png',
      'file://///host/share/a.png',
      'file:///%5C%5Chost/share/a.png',
      'file:///%5c/host/share/a.png',
      'file:////?/UNC/host/share/a.png',
      'file://192.168.1.10/share/a.png',
      'file:///%E0%A4%A',
    ]) {
      expect(isNetworkShareUrl(url), url).toBe(true);
    }
  });

  test('a file on this computer, or any other scheme, is not', () => {
    for (const url of [
      'file:///C:/Users/someone/notes/a.png',
      'file://localhost/C:/notes/a.png',
      'file:///home/someone/a.png',
      'https://host/share/a.png',
      'portalogia-local://abc/a.png',
      'not a url',
    ]) {
      expect(isNetworkShareUrl(url), url).toBe(false);
    }
  });
});

test.describe('LocalPageFolders', () => {
  test('serves the page and the files of its own folder, under an address of its own', () => {
    const tree = scratchTree();
    try {
      const folders = new LocalPageFolders();
      const url = folders.register(tree.page);
      expect(url).toMatch(/^portalogia-local:\/\/[0-9a-f]{32}\/page%20one\.html$/);
      expect(folders.resolve(url)).toBe(tree.page);
      expect(folders.resolve(new URL('css/style.css', url).toString())).toBe(join(tree.root, 'site', 'css', 'style.css'));
      // Every page opened gets its own id: its own origin.
      expect(new URL(folders.register(tree.page)).host).not.toBe(new URL(url).host);
    } finally {
      tree.cleanup();
    }
  });

  test('nothing outside the folder is reached, however the path is written', () => {
    const tree = scratchTree();
    try {
      const folders = new LocalPageFolders();
      const url = folders.register(tree.page);
      const host = new URL(url).host;
      const outside = [
        `portalogia-local://${host}/../private.txt`,
        `portalogia-local://${host}/%2e%2e/private.txt`,
        `portalogia-local://${host}/..%2fprivate.txt`,
        `portalogia-local://${host}/..%5cprivate.txt`,
        `portalogia-local://${host}/${encodeURIComponent(join(tree.root, 'private.txt'))}`,
        `portalogia-local://${host}/C:%5cWindows%5cwin.ini`,
        `portalogia-local://${host}/page%00.html`,
      ];
      for (const address of outside) {
        expect(folders.resolve(address), address).toBeNull();
      }
    } finally {
      tree.cleanup();
    }
  });

  test('a link inside the folder that points out of it is refused', () => {
    const tree = scratchTree();
    try {
      // A junction needs no special rights on Windows, as a symbolic link would.
      symlinkSync(tree.root, join(tree.root, 'site', 'up'), 'junction');
      const folders = new LocalPageFolders();
      const host = new URL(folders.register(tree.page)).host;
      expect(folders.resolve(`portalogia-local://${host}/up/private.txt`)).toBeNull();
    } finally {
      tree.cleanup();
    }
  });

  test('a folder, a missing file, an unknown id or another scheme serves nothing', () => {
    const tree = scratchTree();
    try {
      const folders = new LocalPageFolders();
      const host = new URL(folders.register(tree.page)).host;
      expect(folders.resolve(`portalogia-local://${host}/`)).toBeNull();
      expect(folders.resolve(`portalogia-local://${host}/css`)).toBeNull();
      expect(folders.resolve(`portalogia-local://${host}/missing.html`)).toBeNull();
      expect(folders.resolve(`portalogia-local://${'0'.repeat(32)}/page%20one.html`)).toBeNull();
      expect(folders.resolve(`https://${host}/page%20one.html`)).toBeNull();
      expect(folders.resolve('not a url')).toBeNull();
    } finally {
      tree.cleanup();
    }
  });

  test('such an address is never navigable from outside the page', () => {
    expect(isLocalPageUrl('portalogia-local://abc/page.html')).toBe(true);
    expect(isLocalPageUrl('https://example.com')).toBe(false);
    expect(isLocalPageUrl(undefined)).toBe(false);
    expect(isNavigableUrl('portalogia-local://abc/page.html')).toBe(false);
  });
});
