// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { test, expect, openInActiveTab, pressInChrome, setTabState } from './fixtures';

// A keyboard switch of tabs fades the active background out of the one tab and into the other, in the page frame's
// border timing, rather than sliding it across (`useActiveTabFade`).

interface SeenFade {
  readonly tabIndex: number;
  readonly opacity: readonly string[];
  readonly duration: number;
  readonly easing: string;
  readonly left: string;
}

test.describe('tab switch fade', () => {
  test('Ctrl+Arrow fades the background out of the old tab and into the new one', async ({ electronApp, window, server }) => {
    await window.evaluate(() => window.portalogia.createTab());
    await openInActiveTab(electronApp, window, server.url('/tall?tab-fade'));
    const tabs = window.getByRole('tablist', { name: 'Open tabs' }).getByRole('tab');
    await expect(tabs).toHaveCount(2);
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
    await setTabState(electronApp, window, 'unfocused');

    // Notes every fading background as it's added: which tab it's in, and how it animates.
    await window.evaluate(() => {
      const seen: SeenFade[] = [];
      (window as unknown as { seenFades: SeenFade[] }).seenFades = seen;
      const strip = document.querySelector('[role="tablist"][aria-label="Open tabs"]')!;
      new MutationObserver((records) => {
        for (const record of records) {
          for (const node of Array.from(record.addedNodes)) {
            if (!(node instanceof HTMLElement) || !node.classList.contains('tab-bar__active-fade')) {
              continue;
            }
            const tab = node.closest('.tab-bar__tab')!;
            const animation = node.getAnimations()[0];
            const effect = animation?.effect as KeyframeEffect | undefined;
            const timing = effect?.getTiming();
            seen.push({
              tabIndex: Array.from(strip.querySelectorAll('.tab-bar__tab[data-tab-id]')).indexOf(tab),
              opacity: (effect?.getKeyframes() ?? []).map((frame) => String(frame['opacity'])),
              duration: Number(timing?.duration ?? 0),
              easing: String(timing?.easing ?? ''),
              left: node.style.left,
            });
          }
        }
      }).observe(strip, { childList: true, subtree: true });
    });

    await window.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await window.waitForTimeout(100);
    await pressInChrome(electronApp, 'Control+ArrowLeft');
    await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');

    const seen = await window.evaluate(() => (window as unknown as { seenFades: SeenFade[] }).seenFades);
    expect(seen).toEqual([
      { tabIndex: 1, opacity: ['1', '0'], duration: 160, easing: 'ease-out', left: '' },
      { tabIndex: 0, opacity: ['0', '1'], duration: 160, easing: 'ease-out', left: '' },
    ]);
    // Gone once done, and the new tab shows its own background again.
    await expect(window.locator('.tab-bar__active-fade')).toHaveCount(0);
    await expect(tabs.nth(0)).not.toHaveAttribute('data-fade-target');
  });
});
