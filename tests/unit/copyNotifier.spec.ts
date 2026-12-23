// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-12

import { test, expect } from '@playwright/test';
import { CopyNotifier, type ClipboardReading } from '../../src/main/browser/CopyNotifier';

/** A clipboard, a focus and a clock the test sets by hand, with every announcement recorded. */
function harness() {
  let text = '';
  let focused = true;
  let failing = false;
  let tick: (() => void) | null = null;
  const timeouts: (() => void)[] = [];
  const announced: { bytes: number; source: string | null }[] = [];
  const notifier = new CopyNotifier({
    readClipboard: async (): Promise<ClipboardReading> => {
      if (failing) {
        throw new Error('clipboard busy');
      }
      const held = text;
      return { signature: held, bytes: async () => new TextEncoder().encode(held).length };
    },
    isAppFocused: () => focused,
    announce: (bytes, source) => announced.push({ bytes, source: source ? 'page' : null }),
    setInterval: (callback) => {
      tick = callback;
      return 1;
    },
    setTimeout: (callback) => {
      timeouts.push(callback);
      return 1;
    },
  });
  notifier.start();
  /** Lets the reads a look started finish. */
  const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
  return {
    notifier,
    announced,
    setText: (value: string) => {
      text = value;
    },
    setFocused: (value: boolean) => {
      focused = value;
    },
    setFailing: (value: boolean) => {
      failing = value;
    },
    /** One poll of the clipboard. */
    look: async () => {
      tick?.();
      await settle();
    },
    /** Runs the delayed read after a page's copy event. */
    runTimeouts: async () => {
      timeouts.splice(0).forEach((callback) => callback());
      await settle();
    },
  };
}

test.describe('CopyNotifier', () => {
  test('a change while the app has the focus is announced with its UTF-8 size; no change, nothing', async () => {
    const h = harness();
    await h.look(); // The first look only learns what's there.
    expect(h.announced).toEqual([]);
    h.setText('héllo'); // 6 bytes in UTF-8.
    await h.look();
    expect(h.announced).toEqual([{ bytes: 6, source: null }]);
    await h.look();
    expect(h.announced).toHaveLength(1);
  });

  test('a copy made while the app was in the background is taken in quietly', async () => {
    const h = harness();
    await h.look();
    h.setFocused(false);
    await h.look();
    h.setText('from another app');
    h.setFocused(true);
    await h.look();
    expect(h.announced).toEqual([]);
    h.setText('in the app again');
    await h.look();
    expect(h.announced).toEqual([{ bytes: 16, source: null }]);
  });

  test('a page’s copy event is announced even when the same text was copied before, and not twice by the poll', async () => {
    const h = harness();
    h.setText('same');
    await h.look();
    const page = {} as Electron.WebContents;
    h.notifier.notePageCopy(page);
    await h.runTimeouts();
    h.notifier.notePageCopy(page);
    await h.runTimeouts();
    await h.look();
    expect(h.announced).toEqual([
      { bytes: 4, source: 'page' },
      { bytes: 4, source: 'page' },
    ]);
  });

  test('an empty clipboard, or a failed read, announces nothing and the next look still works', async () => {
    const h = harness();
    h.setText('x');
    await h.look();
    h.setText('');
    await h.look();
    h.notifier.notePageCopy(null);
    await h.runTimeouts();
    expect(h.announced).toEqual([]);
    h.setFailing(true);
    h.setText('later');
    await h.look();
    h.setFailing(false);
    await h.look();
    expect(h.announced).toEqual([{ bytes: 5, source: null }]);
  });
});
