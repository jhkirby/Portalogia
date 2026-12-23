// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { Fragment, useEffect, useRef, type ReactNode } from 'react';
import { TOOLBAR_BUTTONS, type ToolbarButtonId } from '@shared/settings';
import { useSettings } from '../../hooks/useSettings';
import type { Theme } from '../../hooks/useTheme';
import { shortcutOf } from '../../lib/shortcuts';
import {
  DuplicateTabIcon,
  FindIcon,
  LockIcon,
  MoveToWorkspaceIcon,
  SearchIcon,
  SettingsIcon,
  GoogleIcon,
  SplitScreenIcon,
  SwapSidesIcon,
} from '../icons';

interface PageActionsProps {
  /** Whether the screen is split (two tabs side by side): the split button then goes back to one. */
  readonly splitActive: boolean;
  /** Whether exactly two tabs are selected, which the split button splits; otherwise it's disabled (unless split). */
  readonly canSplit: boolean;
  /** Splits the two selected tabs side by side, or goes back to one screen. */
  readonly onToggleSplit: () => void;
  /** While split, the two sides trade places. */
  readonly onSwapSplit: () => void;
  /** Whether Search mode's text goes to Google rather than the results page (the Google button's state). */
  readonly searchWithGoogle: boolean;
  /** Turns searching with Google on or off. */
  readonly onToggleSearchWithGoogle: () => void;
  /** Whether there's a tab to duplicate and room for its copy (a workspace holds at most Settings → Layout's limit). */
  readonly canDuplicate: boolean;
  /** Opens a copy of the active tab right after it. */
  readonly onDuplicateTab: () => void;
  /** Whether another workspace has room for the active tab (Settings → Layout's limit). */
  readonly canMoveTab: boolean;
  /** Opens the popup that moves the active tab to another workspace. */
  readonly onMoveTab: () => void;
  /**
   * Draws the active tab's own tools (`TabActions`: the ad blocker, zoom) after Find, with the window buttons it's
   * given placed just after the ad blocker — or `null` in split screen, where each half of the toolbar has its side's.
   */
  readonly tabActions: ((windowButtons: ReactNode) => ReactNode) | null;
  readonly focusMode: boolean;
  readonly theme: Theme;
  readonly onOpenTabSearch: () => void;
  /** Whether the find bar is open. */
  readonly findOpen: boolean;
  /** Whether find can search the active tab: a page, a terminal, or a PDF with a file open — not the History tab or an empty PDF. */
  readonly canFind: boolean;
  readonly onToggleFind: () => void;
  readonly onToggleFocusMode: () => void;
  readonly onToggleTheme: () => void;
  /** Whether the settings popup is open (the wheel's pressed state). */
  readonly settingsOpen: boolean;
  /** Opens the settings popup, or closes it if it's open. */
  readonly onOpenSettings: () => void;
}

/**
 * The toolbar's right-hand button strip, in three groups split by dividers —
 * nearest the address bar first: page and window tools (tab search, find, the
 * ad blocker, new window, Focus Mode); zoom; appearance (accent color, theme), then the settings wheel. The page-editing tools (Pan, Select, the laser pointer, pen and the
 * rest) are in the Tools sidebar on the right (`ToolsBar`), and the other kinds
 * of tab (PDF, note, terminal, bookmarks, secrets, history) open from the tab
 * row's "+" menu (`NewTabMenu`).
 */
export function PageActions({
  tabActions,
  focusMode,
  theme,
  splitActive,
  canSplit,
  onToggleSplit,
  onSwapSplit,
  searchWithGoogle,
  onToggleSearchWithGoogle,
  canDuplicate,
  onDuplicateTab,
  canMoveTab,
  onMoveTab,
  onOpenTabSearch,
  findOpen,
  canFind,
  onToggleFind,
  onToggleFocusMode,
  onToggleTheme,
  settingsOpen,
  onOpenSettings,
}: PageActionsProps) {
  const { settings } = useSettings();
  const maxTabs = settings.layout.maxTabsPerWorkspace;
  const stripRef = useRef<HTMLDivElement>(null);

  // In a window too narrow for every tool the strip scrolls sideways, with no scroll bar, so an ordinary (vertical)
  // wheel turn scrolls it; a sideways one (a touchpad, Shift+wheel) already does. Not passive, to keep the turn
  // from going anywhere else.
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) {
      return undefined;
    }
    const scrollSideways = (event: WheelEvent): void => {
      if (strip.scrollWidth <= strip.clientWidth || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) {
        return;
      }
      event.preventDefault();
      // A wheel that reports lines rather than pixels.
      const pixels = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 16 : event.deltaY;
      strip.scrollLeft += pixels;
    };
    strip.addEventListener('wheel', scrollSideways, { passive: false });
    return () => strip.removeEventListener('wheel', scrollSideways);
  }, []);

  const windowButtons = (
    <>
        <button
          type="button"
          className="page-actions__button hover-glow icon-hop chrome-tooltip"
          data-hop="expand"
          onClick={onToggleFocusMode}
          aria-pressed={focusMode}
          aria-label={focusMode ? 'Exit Focus Mode' : 'Enter Focus Mode'}
          data-tooltip={`${focusMode ? 'Exit Focus Mode' : 'Enter Focus Mode'} (${shortcutOf('focusMode')})`}
        >
          <span className="icon-hop__glyph">⛶</span>
        </button>
    </>
  );

  // Settings → Layout → Toolbar buttons: shown in the order chosen there, the hidden ones left out.
  const toolButtons: Record<Exclude<ToolbarButtonId, 'zoom'>, ReactNode> = {
    google: (
      <>
        {/* Search with Google: while on, Search mode's text goes to google.com instead of the results page. */}
        <button
          type="button"
          className="page-actions__button hover-glow icon-hop chrome-tooltip"
          onClick={onToggleSearchWithGoogle}
          aria-pressed={searchWithGoogle}
          aria-label="Search with Google"
          data-tooltip={`Search with Google: ${searchWithGoogle ? 'on' : 'off'} (${shortcutOf('searchWithGoogle')})`}
        >
          <GoogleIcon />
        </button>
      </>
    ),
    split: (
      <>
        {/* Split screen: the two selected tabs side by side (the first selected on the left), or back to one. */}
        <button
          type="button"
          className="page-actions__button hover-glow icon-hop chrome-tooltip"
          data-hop="spread"
          onClick={onToggleSplit}
          disabled={!splitActive && !canSplit}
          aria-pressed={splitActive}
          aria-label={splitActive ? 'Back to one screen' : 'Split screen'}
          data-tooltip={
            splitActive
              ? `Back to one screen, the side last used (${shortcutOf('splitScreen')})`
              : canSplit
                ? `Split screen: the two selected tabs side by side (${shortcutOf('splitScreen')})`
                : `Split screen: select two tabs first, with Ctrl+click (${shortcutOf('splitScreen')})`
          }
        >
          <SplitScreenIcon split={splitActive} />
        </button>
      </>
    ),
    duplicate: (
      <>
        {/* A copy of the active tab, right after it: the same page, file or kind of tool. */}
        <button
          type="button"
          className="page-actions__button hover-glow icon-hop chrome-tooltip"
          data-hop="nudge"
          onClick={onDuplicateTab}
          disabled={!canDuplicate}
          aria-label="Duplicate tab"
          data-tooltip={
            canDuplicate
              ? `Duplicate tab (${shortcutOf('duplicateTab')})`
              : `Duplicate tab: this workspace already has ${maxTabs} tabs, the most it can hold`
          }
        >
          <DuplicateTabIcon />
        </button>
      </>
    ),
    move: (
      <>
        {/* The active tab to another workspace — one with room for it — picked in a popup over the page. */}
        <button
          type="button"
          className="page-actions__button hover-glow icon-hop chrome-tooltip"
          data-hop="slide"
          onClick={onMoveTab}
          disabled={!canMoveTab}
          aria-label="Move tab to workspace"
          data-tooltip={
            canMoveTab ? 'Move tab to another workspace' : 'Move tab: no other workspace has room for it'
          }
        >
          <MoveToWorkspaceIcon />
        </button>
      </>
    ),
    searchTabs: (
      <>
        <button
          type="button"
          className="page-actions__button hover-glow icon-hop chrome-tooltip"
          data-hop="search"
          onClick={onOpenTabSearch}
          aria-label="Search tabs"
          data-tooltip={`Search tabs (${shortcutOf('searchTabs')})`}
        >
          <SearchIcon />
        </button>
      </>
    ),
    find: (
      <>
        <button
          type="button"
          className="page-actions__button hover-glow icon-hop chrome-tooltip"
          data-hop="scan"
          onClick={onToggleFind}
          disabled={!canFind}
          aria-pressed={findOpen}
          aria-label={findOpen ? 'Close find' : 'Find'}
          data-tooltip={`${findOpen ? 'Close find' : 'Find'} (${shortcutOf('find')})`}
        >
          <FindIcon />
        </button>
      </>
    ),
  };

  return (
    <div ref={stripRef} className="page-actions">
      {/* While split: the two sides trade places. */}
      {splitActive && (
        <button
          type="button"
          className="page-actions__button hover-glow icon-hop chrome-tooltip"
          data-hop="flip"
          onClick={onSwapSplit}
          aria-label="Swap sides"
          data-tooltip="Swap sides"
        >
          <SwapSidesIcon />
        </button>
      )}
      {[...settings.layout.toolbarOrder, ...TOOLBAR_BUTTONS.filter((id) => !settings.layout.toolbarOrder.includes(id))]
        .filter((id): id is Exclude<ToolbarButtonId, 'zoom'> => id !== 'zoom' && !settings.layout.toolbarHidden.includes(id))
        .map((id) => (
          <Fragment key={id}>{toolButtons[id]}</Fragment>
        ))}
      {/* Focus Mode sits right after the ad blocker (`TabActions` places them), in the first group.
          In split screen each half has its own ad blocker, so here they just follow Find. */}
      {tabActions ? (
        tabActions(windowButtons)
      ) : (
        <>
          {windowButtons}
          <span className="page-actions__divider" role="separator" aria-hidden="true" />
        </>
      )}
      <button
        type="button"
        className="page-actions__button hover-glow icon-hop chrome-tooltip"
        data-hop="spin"
        onClick={onToggleTheme}
        aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        data-tooltip={`${theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} (${shortcutOf('toggleTheme')})`}
      >
        <span className="icon-hop__glyph">{theme === 'dark' ? '☾︎' : '☀︎'}</span>
      </button>
      {/* Lock: every window is covered by the password screen until the password is given (main's `lockApp`). */}
      <button
        type="button"
        className="page-actions__button hover-glow icon-hop chrome-tooltip"
        data-hop="shake"
        onClick={() => window.portalogia.lockApp()}
        aria-label="Lock"
        data-tooltip={`Lock (${shortcutOf('lock')})`}
      >
        <LockIcon />
      </button>
      {/* Settings, in a popup over the page. */}
      <button
        type="button"
        className="page-actions__button hover-glow icon-hop chrome-tooltip"
        data-hop="spin"
        onClick={onOpenSettings}
        // Stays live while the Settings popup disables the rest of the window (settings-popup.css): it closes it.
        data-settings-toggle=""
        aria-pressed={settingsOpen}
        aria-label="Settings"
        data-tooltip="Settings"
      >
        <SettingsIcon />
      </button>
    </div>
  );
}
