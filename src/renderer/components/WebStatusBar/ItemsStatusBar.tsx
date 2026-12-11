// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import type { ReactNode } from 'react';
import { FocusHint } from '../FocusHint';
import { StatusStrip } from '../StatusStrip';

interface ItemsStatusBarProps {
  /** What the page's own stat bar shows, item by item, or `null` before its page has said. */
  readonly items: readonly string[] | null;
  /** What the bar describes, for assistive technology: "Note statistics". */
  readonly label: string;
  /** Whether the tab's page has the keyboard (`BrowserState.contentFocused`), for the focus hint at the far right. */
  readonly contentFocused: boolean;
  /** The keys that give the keyboard back to the chrome from this kind of page. */
  readonly unfocusKeys: string;
  /** How many of the first items stay put at the left (the pointer, and the scroll range where the page has one). */
  readonly pinnedCount: number;
}

/**
 * The bar along the window's bottom in split screen when the side used last is a note, PDF or terminal: that page's
 * own stat bar is hidden, and its items (`TabStatItems`) are shown here instead, the whole width across, in the web
 * page's bar's look (`WebStatusBar`).
 */
export function ItemsStatusBar({ items, label, contentFocused, unfocusKeys, pinnedCount }: ItemsStatusBarProps) {
  const shown = items ?? ['…'];
  // The bar's items keep their places as their numbers change: keyed by position.
  const itemAt = (item: string, index: number): ReactNode => (
    <span
      key={index}
      className={`web-status__item${index === 0 ? ' web-status__pointer' : index === 1 && pinnedCount > 1 ? ' web-status__scroll' : ''}`}
    >
      {item}
    </span>
  );
  return (
    <StatusStrip
      className="web-status"
      label={label}
      pinned={shown.slice(0, pinnedCount).map(itemAt)}
      hint={<FocusHint focused={contentFocused} unfocusKeys={unfocusKeys} />}
    >
      {shown.slice(pinnedCount).map((item, index) => itemAt(item, index + pinnedCount))}
    </StatusStrip>
  );
}
