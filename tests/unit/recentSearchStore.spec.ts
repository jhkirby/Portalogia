// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import { test, expect } from '@playwright/test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RECENT_SEARCHES_MAX, RecentSearchStore } from '../../src/main/search/RecentSearchStore';

const folders: string[] = [];
function tempFile(): string {
  const folder = mkdtempSync(join(tmpdir(), 'pl-recent-'));
  folders.push(folder);
  return join(folder, 'recent-searches.json');
}
test.afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

test.describe('RecentSearchStore', () => {
  test('lists matches newest first, those starting with the text before those only containing it', () => {
    let clock = 1;
    const store = new RecentSearchStore(null, () => clock++);
    store.add('cute kittens');
    store.add('kittens');
    store.add('dogs');
    expect(store.matching('kit', 10)).toEqual(['kittens', 'cute kittens']);
    expect(store.matching('KIT', 10)).toEqual(['kittens', 'cute kittens']);
    expect(store.matching('   ', 10)).toEqual([]);
    expect(store.matching('kit', 1)).toEqual(['kittens']);
  });

  test('keeps each search once, at its latest use, and ignores blank text', () => {
    const store = new RecentSearchStore(null);
    store.add('Kittens');
    store.add('dogs');
    store.add('  kittens  ');
    store.add('   ');
    expect(store.matching('s', 10)).toEqual(['kittens', 'dogs']);
  });

  test('caps the list, dropping the oldest', () => {
    const store = new RecentSearchStore(null);
    for (let n = 0; n <= RECENT_SEARCHES_MAX; n++) {
      store.add(`query ${n}`);
    }
    const all = store.matching('query', RECENT_SEARCHES_MAX + 10);
    expect(all).toHaveLength(RECENT_SEARCHES_MAX);
    expect(all).not.toContain('query 0');
  });

  test('clears a span of time, or everything, as Clear History does', () => {
    let clock = 100;
    const store = new RecentSearchStore(null, () => clock);
    store.add('old');
    clock = 200;
    store.add('new');
    expect(store.removeSince(150)).toBe(1);
    expect(store.matching('o', 10)).toEqual(['old']);
    expect(store.removeSince(null)).toBe(1);
    expect(store.matching('o', 10)).toEqual([]);
  });

  test('survives a restart, and treats a damaged file as empty', () => {
    const file = tempFile();
    const first = new RecentSearchStore(file);
    first.add('kittens');
    first.flush();
    expect(new RecentSearchStore(file).matching('kit', 10)).toEqual(['kittens']);

    writeFileSync(file, '{ not json');
    expect(new RecentSearchStore(file).matching('kit', 10)).toEqual([]);
    writeFileSync(file, JSON.stringify([{ query: 42, timestamp: 'x' }]));
    expect(new RecentSearchStore(file).matching('4', 10)).toEqual([]);
  });
});
