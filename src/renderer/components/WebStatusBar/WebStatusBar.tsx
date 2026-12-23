// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import { useEffect, useRef, useState } from 'react';
import type { PageStats } from '@shared/ipc-contract';
import { formatPointerPosition } from '../../hooks/usePointerPosition';
import { formatScrollExtent, SCROLL_EXTENT_TITLE } from '../../hooks/useScrollExtent';
import type { ContentState } from '@shared/tab-state';
import { ContentStateBadge } from '../ContentStateBadge';
import { StatusStrip } from '../StatusStrip';

interface WebStatusBarProps {
  /** The page's stats, or `null` before it has counted (a page still loading). */
  readonly stats: PageStats | null;
  /** How the page is held (`BrowserState.contentState`), for the badge at the bar's far right. */
  readonly contentState: ContentState;
  /** Whether the tab has the content states (`BrowserState.contentHasStates`): with none, no badge is shown. */
  readonly contentHasStates: boolean;
}

/**
 * The bar along the bottom of a web page's tab, like a note's or a PDF's: where
 * the pointer is over the page, the page's words, characters, images, links, bytes and elements, the element with
 * the keyboard and the one under the pointer, and while text is selected, its words and characters. Drawn by the
 * chrome in the strip main keeps free below the page (`STATUS_BAR_HEIGHT_PX`),
 * from what the page itself counted (`tabStats.ts`).
 */
export function WebStatusBar({ stats, contentState, contentHasStates }: WebStatusBarProps) {
  // The page stops reporting what's under the pointer once the pointer leaves it, which would take the bar's
  // "Hovering" item away just as the pointer reaches the bar to scroll to it. So while the pointer is on the bar,
  // the last element hovered in the page stays shown.
  const lastHoveredRef = useRef<string | null>(null);
  const [heldHovered, setHeldHovered] = useState<string | null>(null);
  useEffect(() => {
    if (stats?.hovered) {
      lastHoveredRef.current = stats.hovered;
    }
  }, [stats?.hovered]);
  const hovered = stats?.hovered ?? heldHovered;

  const count = (value: number | undefined, one: string, many: string): string =>
    value === undefined ? `… ${many}` : `${value.toLocaleString()} ${value === 1 ? one : many}`;

  return (
    <StatusStrip
      className="web-status"
      label="Page statistics"
      pinned={
        <>
          <span className="web-status__item web-status__pointer" title="Pointer position in the page (x×y, in CSS pixels from its top-left)">
            {formatPointerPosition(stats?.pointer ?? null)}
          </span>
          <span className="web-status__item web-status__scroll" title={SCROLL_EXTENT_TITLE}>
            {formatScrollExtent(stats?.scroll ?? null)}
          </span>
        </>
      }
      hint={contentHasStates ? <ContentStateBadge state={contentState} tooltip="chrome" /> : null}
      onHoverChange={(over) => setHeldHovered(over ? lastHoveredRef.current : null)}
    >
      <span className="web-status__item">{count(stats?.words, 'word', 'words')}</span>
      <span className="web-status__item">{count(stats?.characters, 'character', 'characters')}</span>
      <span className="web-status__item">{count(stats?.images, 'image', 'images')}</span>
      <span className="web-status__item">{count(stats?.links, 'link', 'links')}</span>
      <span className="web-status__item">{count(stats?.bytes, 'byte', 'bytes')}</span>
      <span className="web-status__item">{count(stats?.elements, 'element', 'elements')}</span>
      {stats?.selection && (
        <span className="web-status__selection" aria-label="Selection">
          <span className="web-status__item">Selected:</span>
          <span className="web-status__item">{count(stats.selection.words, 'word', 'words')}</span>
          <span className="web-status__item">{count(stats.selection.characters, 'character', 'characters')}</span>
        </span>
      )}
      {/* What has the keyboard, then what's under the pointer: last, each cut short past a set width so a long
          description doesn't stretch the bar's scroll. */}
      {(stats?.focused || hovered) && (
        <span className="web-status__elements">
          {stats?.focused && (
            <span className="web-status__element" title={stats.focused}>
              Focus: {stats.focused}
            </span>
          )}
          {hovered && (
            <span className="web-status__element web-status__element--hovered" title={hovered}>
              Hovering: {hovered}
            </span>
          )}
        </span>
      )}
    </StatusStrip>
  );
}
