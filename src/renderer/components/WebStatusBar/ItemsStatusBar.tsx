// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import type { ReactNode } from 'react';
import type { ContentState } from '@shared/tab-state';
import { ContentStateBadge } from '../ContentStateBadge';
import { StatusStrip } from '../StatusStrip';

interface ItemsStatusBarProps {
  /** What the page's own stat bar shows, item by item, or `null` before its page has said. */
  readonly items: readonly string[] | null;
  /** What the bar describes, for assistive technology: "Note statistics". */
  readonly label: string;
  /** How the tab's page is held (`BrowserState.contentState`), for the badge at the far right. */
  readonly contentState: ContentState;
  /** Whether the tab has the content states (`BrowserState.contentHasStates`): with none, no badge is shown. */
  readonly contentHasStates: boolean;
  /** How many of the first items stay put at the left (the pointer, and the scroll range where the page has one). */
  readonly pinnedCount: number;
}

/**
 * The chrome's bar for a note, PDF or terminal, standing in for the page's own: in split screen (where the side used
 * last has its items here, the whole width across), and while the tab is unfocused (its page is hidden under a blurred
 * still, `UnfocusCover`, and the bar stays sharp). Its items (`TabStatItems`) in the web page's bar's look
 * (`WebStatusBar`).
 */
export function ItemsStatusBar({ items, label, contentState, contentHasStates, pinnedCount }: ItemsStatusBarProps) {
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
      hint={contentHasStates ? <ContentStateBadge state={contentState} tooltip="chrome" /> : null}
    >
      {shown.slice(pinnedCount).map((item, index) => itemAt(item, index + pinnedCount))}
    </StatusStrip>
  );
}
