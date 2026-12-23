// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import type { ReactNode } from 'react';
import { shortcutOf } from '../../lib/shortcuts';
import { AutofillIcon, GlobeIcon, QrCodeIcon, ShieldIcon } from '../icons';
import { NoteWidthControl } from '../NoteWidthControl';
import { ZoomControl } from '../ZoomControl';
import { useSettings } from '../../hooks/useSettings';

interface TabActionsProps {
  /** Saves a QR code of the web page's address, asking where; `null` hides the button (not a web page, or home). */
  readonly onSaveQrCode: (() => void) | null;
  /** Whether filling saved secrets into this tab's pages is on, with how to switch it; `null` hides the button (as the ad blocker's). */
  readonly autofill: { readonly on: boolean; readonly onToggle: () => void } | null;
  /**
   * For a page opened from the computer: whether it may reach the internet, with how to switch it; `null` hides the
   * button (any other page). It stands where the ad blocker would, which such a page doesn't have.
   */
  readonly localNetwork: { readonly allowed: boolean; readonly onToggle: () => void } | null;
  /** Whether the ad blocker button is shown — web pages only (not the home page, a PDF, a terminal or History). */
  readonly showAdBlock: boolean;
  /** Whether the ad blocker is blocking on the page: on globally, and not turned off for this site. */
  readonly adBlockActive: boolean;
  /** Whether the ad blocker is switched off everywhere — the button then can't turn it on per site. */
  readonly adBlockGloballyOff: boolean;
  /** Requests, popups and elements blocked since the page began loading. */
  readonly adBlockBlockedCount: number;
  /** The page's hostname, for the button's accessible label. */
  readonly adBlockSite: string;
  /** Turns blocking off or back on for the page's site. */
  readonly onToggleAdBlock: () => void;
  /** Whether the zoom control is shown — hidden on a History, Bookmarks or Secrets tab, which don't zoom. */
  readonly showZoom: boolean;
  readonly canZoom: boolean;
  /** The tab's current zoom, within its range. */
  readonly zoomPercent: number;
  readonly onZoomOut: () => void;
  readonly onZoomIn: () => void;
  readonly onSetZoom: (percent: number) => void;
  /** A note's width slider, shown just left of the zoom on a Markdown tab with a note open; `null` elsewhere. */
  readonly noteWidth: {
    readonly percent: number;
    readonly minPercent: number;
    readonly enabled: boolean;
    readonly onChange: (percent: number) => void;
  } | null;
  /**
   * Whether these sit in the toolbar's one strip of page tools (`PageActions`), each group followed by a divider
   * from what comes next — rather than at the end of one half of a split's toolbar, with nothing after them.
   */
  readonly inStrip: boolean;
  /** Buttons that share the ad blocker's group, just after it (the strip's Focus Mode). */
  readonly afterAdBlock?: ReactNode;
}

/**
 * One tab's own tools in the toolbar: a QR code of its page, autofill of saved secrets, the ad blocker for its site, and its zoom. The active tab's sit in
 * `PageActions`; in split screen each half of the toolbar has its side's.
 */
export function TabActions({
  onSaveQrCode,
  autofill,
  localNetwork,
  showAdBlock,
  adBlockActive,
  adBlockGloballyOff,
  adBlockBlockedCount,
  adBlockSite,
  onToggleAdBlock,
  showZoom,
  canZoom,
  zoomPercent,
  onZoomOut,
  onZoomIn,
  onSetZoom,
  noteWidth,
  inStrip,
  afterAdBlock,
}: TabActionsProps) {
  // Settings → Layout → Toolbar buttons: the zoom can be hidden (a note's width stays).
  const zoomHidden = useSettings().settings.layout.toolbarHidden.includes('zoom');
  return (
    <>
      {onSaveQrCode && (
        <button
          type="button"
          className="page-actions__button hover-glow icon-hop chrome-tooltip"
          data-hop="pop"
          onClick={onSaveQrCode}
          aria-label="Create QR code for this page"
          data-tooltip={`Create QR code for this page (${shortcutOf('qrCode')})`}
        >
          <QrCodeIcon />
        </button>
      )}
      {autofill && (
        <button
          type="button"
          className="page-actions__button hover-glow icon-hop chrome-tooltip"
          data-hop="pop"
          onClick={autofill.onToggle}
          // Lit while autofill is *off*, as the ad blocker's is, so the default (filling) state stays quiet.
          aria-pressed={!autofill.on}
          aria-label={autofill.on ? 'Turn off secrets autofill for this tab' : 'Turn on secrets autofill for this tab'}
          data-tooltip={autofill.on ? 'Secrets autofill is on for this tab' : 'Secrets autofill is off for this tab'}
        >
          <AutofillIcon off={!autofill.on} />
        </button>
      )}
      {localNetwork && (
        <button
          type="button"
          className="page-actions__button hover-glow icon-hop chrome-tooltip"
          data-hop="pop"
          onClick={localNetwork.onToggle}
          // Lit while the internet is *on*: for a page from the computer, being cut off is the quiet default.
          aria-pressed={localNetwork.allowed}
          aria-label={localNetwork.allowed ? 'Block internet for this local page' : 'Allow internet for this local page'}
          data-tooltip={
            localNetwork.allowed
              ? 'This local page can reach the internet'
              : 'This local page can’t reach the internet'
          }
        >
          <GlobeIcon off={!localNetwork.allowed} />
        </button>
      )}
      {showAdBlock && (
        <button
          type="button"
          className="page-actions__button hover-glow icon-hop page-actions__button--adblock chrome-tooltip"
          data-hop="shield"
          onClick={onToggleAdBlock}
          disabled={adBlockGloballyOff}
          // Lit while the blocker is *off* here, so the default (blocking) state stays quiet.
          aria-pressed={!adBlockActive}
          aria-label={adBlockActive ? `Turn off ad blocker for ${adBlockSite}` : `Turn on ad blocker for ${adBlockSite}`}
          data-tooltip={
            adBlockGloballyOff
              ? 'Ad blocker is off (View menu)'
              : adBlockActive
                ? `${adBlockBlockedCount} ${adBlockBlockedCount === 1 ? 'ad' : 'ads'} blocked (${shortcutOf('adBlockSite')})`
                : `Ads allowed on this site (${shortcutOf('adBlockSite')})`
          }
        >
          <ShieldIcon off={!adBlockActive} />
        </button>
      )}
      {afterAdBlock}
      {(inStrip || ((showAdBlock || localNetwork !== null) && showZoom)) && <span className="page-actions__divider" role="separator" aria-hidden="true" />}
      {showZoom && (
        <>
          {noteWidth && <NoteWidthControl {...noteWidth} />}
          {!zoomHidden && <ZoomControl percent={zoomPercent} canZoom={canZoom} onZoomOut={onZoomOut} onZoomIn={onZoomIn} onSetZoom={onSetZoom} />}
          {inStrip && <span className="page-actions__divider" role="separator" aria-hidden="true" />}
        </>
      )}
    </>
  );
}
