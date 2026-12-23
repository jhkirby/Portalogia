// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-12

import { useEffect, useRef, type ReactNode, type Ref } from 'react';
import { CopiedNotice } from './CopiedNotice';

interface StatusStripProps {
  /** The bar's own class (`md-status`, `pdf-status`, `terminal-status`, `web-status`), for its look. */
  readonly className: string;
  /** What the bar describes, for assistive technology: "Note statistics". */
  readonly label: string;
  /** The items that never move: the pointer's position, and the scroll range where the page has one. */
  readonly pinned: ReactNode;
  /** Everything else, which scrolls sideways under the pinned items when the bar is too narrow for it. */
  readonly children: ReactNode;
  /** The focus hint, fixed at the bar's right end. */
  readonly hint: ReactNode;
  /** The bar's own element, for a page that looks inside it (the note's jump boxes). */
  readonly barRef?: Ref<HTMLElement>;
  /** Told when the pointer comes onto the bar (`true`) and leaves it (`false`). */
  readonly onHoverChange?: (over: boolean) => void;
}

/**
 * The layout every stat bar shares: the pinned items at the left, a thin vertical line, then the rest, then the
 * focus hint at the far right. A narrow window can't show everything, so the middle part scrolls sideways between
 * the line and the hint. A copy's "Copied N bytes" shows just left of the hint for a moment (`CopiedNotice`). Its scroll bar is hidden, and an upright mouse wheel scrolls it sideways too.
 *
 * Its wrappers' classes leave out `status__item`, so the items a page reads out for the split-screen bar
 * (`TabStatItems`) are the same as before.
 */
export function StatusStrip({ className, label, pinned, children, hint, barRef, onHoverChange }: StatusStripProps) {
  const trackRef = useRef<HTMLDivElement>(null);

  // Most mice have only an upright wheel, so it moves the items sideways here. Ctrl+wheel is left alone: it zooms
  // the tab. Added by hand because React's wheel listeners are passive and can't stop the page from scrolling.
  useEffect(() => {
    const track = trackRef.current;
    if (!track) {
      return;
    }
    const onWheel = (event: WheelEvent): void => {
      if (event.ctrlKey || track.scrollWidth <= track.clientWidth) {
        return;
      }
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (delta === 0) {
        return;
      }
      event.preventDefault();
      track.scrollLeft += delta;
    };
    track.addEventListener('wheel', onWheel, { passive: false });
    return () => track.removeEventListener('wheel', onWheel);
  }, []);

  return (
    <footer
      ref={barRef}
      className={`status-strip ${className}`}
      aria-label={label}
      onPointerEnter={onHoverChange && (() => onHoverChange(true))}
      onPointerLeave={onHoverChange && (() => onHoverChange(false))}
    >
      <div className="status-strip__pinned">{pinned}</div>
      <div ref={trackRef} className="status-strip__track">
        {children}
      </div>
      <CopiedNotice />
      {hint}
    </footer>
  );
}
