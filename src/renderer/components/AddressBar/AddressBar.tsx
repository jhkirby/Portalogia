// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-23

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { AddressSuggestionItem } from '@shared/ipc-contract';
import type { AddressMode } from '@shared/search';
import type { BookmarkState, LoadBytes } from '@shared/tab-state';
import { looksLikeUrl } from '@shared/url';
import { useAnimatedPlaceholder } from '../../hooks/useAnimatedPlaceholder';
import { useFadingProgress, useFadingValue } from '../../hooks/useFadingProgress';
import { formatByteCount } from '../../lib/formatBytes';
import { useHistorySuggestions } from '../../hooks/useHistorySuggestions';
import { useRecentSearches } from '../../hooks/useRecentSearches';
import { pageLabel } from '../../lib/pageLabel';
import { rankSuggestions } from '../../lib/suggestionRanking';
import { showKeyboardTooltip } from '../../lib/chromeTooltips';
import { shortcutOf } from '../../lib/shortcuts';
import { AddressModeIcon, BookmarkStarIcon, NotSecureIcon, ReloadIcon } from '../icons';
import { useSettings } from '../../hooks/useSettings';
import { CopyBarButton } from './CopyBarButton';
import { isSettingsOpen } from '../../lib/settingsOpen';

interface AddressBarProps {
  /** The active tab's current URL; used to keep the field in sync with navigation. */
  readonly url: string;
  readonly isLoading: boolean;
  /** How far the page's load has got, 0-100, or `null` when there's none to show (see `BrowserTabState.loadProgress`). */
  readonly loadProgress: number | null;
  /** The load's bytes so far over the bytes it's loading, beside the percentage, or `null` (see `BrowserTabState.loadBytes`). */
  readonly loadBytes: LoadBytes | null;
  /** Called with the raw typed text on submit; normalization happens on the main-process side. */
  readonly onNavigate: (input: string) => void;
  /** Every saved bookmark, filtered locally against the draft to power the suggestions dropdown. */
  readonly bookmarks: readonly BookmarkState[];
  /** Whether the active tab's URL is already bookmarked — drives the star's filled/outline state. */
  readonly isBookmarked: boolean;
  /** Whether there's a page to bookmark (a terminal tab has no URL). */
  readonly canBookmark: boolean;
  /** The saved name of the active page's bookmark, or `null` if it isn't bookmarked — shown as a bubble in place of the URL while the field isn't focused (a page that isn't bookmarked gets its domain instead). */
  readonly bookmarkName: string | null;
  /** Called when the star is clicked: bookmarks the page, or removes its bookmark. */
  readonly onToggleBookmark: () => void;
  /** Whether there's a page to reload (or stop): a web tab. */
  readonly canReload: boolean;
  /** The web tab the bar is for, whose address the copy button copies; `null` when it shows none. */
  readonly tabId: string | null;
  /** Reloads the page, or stops it while it loads. */
  readonly onReloadOrStop: () => void;
  /** Stops the page's load: a click anywhere on the bar (but its buttons) while it loads. */
  readonly onStop: () => void;
  /** Whether the URL/Search toggle shows: a web tab's bar. */
  readonly showModeToggle: boolean;
  /** What typed text is taken as for this tab: only addresses, or searches too. */
  readonly addressMode: AddressMode;
  /**
   * Whether the month's searches are used up: the toggle is off then, and the bar acts as a plain browser bar (an
   * address opens, other text searches Google) whatever the mode.
   */
  readonly searchesExhausted: boolean;
  /** When searching comes back (ms since the epoch), for the disabled toggle's tooltip; `null` if not known. */
  readonly searchesResetAt: number | null;
  /** Switches URL mode and Search mode (also Ctrl+Shift+L). */
  readonly onToggleAddressMode: () => void;
  /**
   * Whether Ctrl+/ puts the caret here; true by default. Off for the toolbar's bar in Focus Mode, where the bar is
   * out of sight and the centered one (`FocusSearch`, App.tsx) takes the key instead.
   */
  readonly takesFocusShortcut?: boolean;
  /** Whether the address bar was asked to take the caret a moment ago: one drawn since then takes it (a new tab's). */
  readonly wasFocusJustAsked?: () => boolean;
  /** Puts the caret here as soon as it's shown: the centered bar, opened by the key. */
  readonly autoFocus?: boolean;
  /** Escape in the box, after it has put the address back: the centered bar closes. */
  readonly onEscape?: () => void;
}

/** How long the "Not a URL" hint stays, unless the next keystroke clears it first. */
const NOT_A_URL_HINT_MS = 3000;

/**
 * A short date for the disabled toggle's tooltip ("Jan 1").
 * @param at The moment (ms since the epoch).
 */
function shortDate(at: number): string {
  return new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** Vertical gap, in CSS pixels, between the address bar's own bottom edge and the suggestions overlay below it. */
const DROPDOWN_GAP_PX = 6;

/**
 * The unified address/search bar. Kept as local, editable "draft" state
 * distinct from the `url` prop so the user's typing is never clobbered by
 * state pushes — the draft is only resynced from `url` while the field
 * isn't focused (e.g. after the page navigates on its own, or a link was
 * clicked in-page). Shows a search or a globe glyph depending on whether
 * the current draft would navigate or search, so it reads as one
 * "search-or-go" box the way other browsers' omniboxes do.
 *
 * While focused with a non-empty draft that matches a bookmark or a recently
 * reached page (bookmarks first, then the most recent pages, ten at most),
 * also shows those matches as a dropdown below the field — Up/Down moves
 * the highlight, Enter (or a click) navigates to the highlighted one
 * instead of submitting the typed text. That dropdown isn't rendered here
 * at all, or anywhere in this chrome's own DOM: it lives entirely in its
 * own dedicated `WebContentsView` (`suggestions.html`, see
 * `SuggestionsOverlay` on the main-process side), specifically so the
 * active tab's own view never has to be hidden or frozen just because the
 * dropdown is open — unlike `BookmarkPopup`, a real modal, this dropdown
 * is meant to look like it's simply floating over a page that's still
 * fully live underneath it. This component's job is just to compute the
 * match list and keyboard-selected index, measure where the dropdown
 * should sit, and push both down via `syncAddressSuggestions` — the only
 * channel that connects the two.
 */
export function AddressBar({
  url,
  isLoading,
  loadProgress,
  loadBytes,
  onNavigate,
  bookmarks,
  isBookmarked,
  canBookmark,
  bookmarkName,
  onToggleBookmark,
  canReload,
  tabId,
  onReloadOrStop,
  onStop,
  showModeToggle,
  addressMode,
  searchesExhausted,
  searchesResetAt,
  onToggleAddressMode,
  takesFocusShortcut = true,
  wasFocusJustAsked,
  autoFocus = false,
  onEscape,
}: AddressBarProps) {
  const [draft, setDraft] = useState(url);
  // The "Not a URL" hint, after Enter on text that isn't an address in URL mode; `shakeKey` restarts the shake.
  const [showNotUrlHint, setShowNotUrlHint] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  useEffect(() => {
    if (!showNotUrlHint) {
      return undefined;
    }
    const timer = setTimeout(() => setShowNotUrlHint(false), NOT_A_URL_HINT_MS);
    return () => clearTimeout(timer);
  }, [showNotUrlHint, shakeKey]);
  // URL mode refuses plain text, unless searches have run out (the bar is a plain browser bar then).
  const refusesText = showModeToggle && addressMode === 'url' && !searchesExhausted;

  // When the load's progress goes (a second after 100%), it fades out rather than vanishing.
  const shownProgress = useFadingProgress(loadProgress);
  const shownBytes = useFadingValue(loadBytes);
  const [isFocused, setIsFocused] = useState(false);
  // -1: no row highlighted, so Enter submits what's typed. Down moves into the list.
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [dropdownRect, setDropdownRect] = useState<{ top: number; left: number; width: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLFormElement>(null);
  const bookmarkRef = useRef<HTMLButtonElement>(null);
  const modeRef = useRef<HTMLButtonElement>(null);
  // The button the arrow keys have moved onto from the field (`moveKeyTarget`), shown as if hovered; the field keeps
  // the keyboard. Bumped `keyHoverTick` shows its tooltip again after a key took it down.
  const [keyTarget, setKeyTarget] = useState<'bookmark' | 'mode' | null>(null);
  const [keyHoverTick, setKeyHoverTick] = useState(0);

  useEffect(() => {
    if (document.activeElement !== inputRef.current) {
      setDraft(url);
    }
  }, [url]);

  // Ctrl+/ (menu accelerator, see buildMenu.ts) jumps here regardless of
  // which tab's WebContentsView currently has focus; `onFocus` below
  // already selects the text once it lands.
  // Ctrl+Shift+? empties it as well, for a new search.
  useEffect(() => {
    if (!takesFocusShortcut) {
      return undefined;
    }
    const stopListening = window.portalogia.onFocusAddressBar((clear) => {
      // Settings is open: Ctrl+/ goes to its search box instead.
      if (isSettingsOpen()) {
        return;
      }
      if (clear) {
        setDraft('');
      }
      inputRef.current?.focus();
    });
    // A new tab's request can arrive before this bar is drawn, and go to the one it replaces.
    if (wasFocusJustAsked?.()) {
      inputRef.current?.focus();
    }
    return stopListening;
  }, [takesFocusShortcut, wasFocusJustAsked]);
  // The centered bar: the caret goes straight in.
  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
    }
  }, [autoFocus]);

  const query = draft.trim().toLowerCase();
  const { settings } = useSettings();
  // General → Search suggestions: none at all when off, else at most the number chosen.
  const maxSuggestions = settings.general.suggestionsEnabled ? settings.general.suggestionsCount : 0;
  // Search mode (or any bar once searches have run out, when text goes to Google): recent searches come first.
  const inSearchMode = showModeToggle && (addressMode === 'search' || searchesExhausted);
  const recentSearches = useRecentSearches(draft, isFocused && inSearchMode);
  const recentPages = useHistorySuggestions('url', draft, isFocused);
  // The bookmarks whose name matches come first, then those matching only by URL, then the pages most recently
  // reached the same way (`rankSuggestions`) — all capped at `maxSuggestions`.
  const suggestions = useMemo((): readonly AddressSuggestionItem[] => {
    if (!query || maxSuggestions === 0) {
      return [];
    }
    // A recent search's row carries the words themselves, which picking it searches for again.
    const searches = recentSearches.map((words) => ({ id: `search:${words}`, title: words, url: words, kind: 'search' as const }));
    const pages = rankSuggestions(
      [...bookmarks].reverse().map((bookmark) => ({ id: bookmark.id, title: bookmark.title, url: bookmark.url })),
      recentPages.map((page) => ({ id: `history:${page.url}`, title: page.title, url: page.url })),
      query,
      maxSuggestions,
    );
    return [...searches, ...pages].slice(0, maxSuggestions);
  }, [bookmarks, query, recentPages, recentSearches, maxSuggestions]);

  const isDropdownOpen = isFocused && suggestions.length > 0;
  const clampedIndex = Math.min(selectedIndex, suggestions.length - 1);
  // The list the overlay was last given, which a click's index refers into.
  const shownRef = useRef<readonly AddressSuggestionItem[]>([]);

  // Measured fresh each time the dropdown opens (and on window resize while
  // it's open) — this is the position the main process sizes and mounts
  // the overlay view at (see the sync effect below), the same values this
  // bar's own portal-based dropdown used to position itself with directly.
  useLayoutEffect(() => {
    if (!isDropdownOpen) {
      setDropdownRect(null);
      return;
    }
    const updateRect = (): void => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (rect) {
        setDropdownRect({ top: rect.bottom, left: rect.left, width: rect.width });
      }
    };
    updateRect();
    window.addEventListener('resize', updateRect);
    return () => window.removeEventListener('resize', updateRect);
  }, [isDropdownOpen]);

  // Pushes this bar's current dropdown state to its overlay on every
  // change — open/closed, position, matches, and keyboard selection.
  // Fire-and-forget (see `syncAddressSuggestions`'s own doc comment); the
  // overlay's own view mounts/unmounts and resizes itself in response.
  useEffect(() => {
    if (!isDropdownOpen || !dropdownRect) {
      window.portalogia.syncAddressSuggestions({ open: false, rect: null, suggestions: [], selectedIndex: 0 });
      return;
    }
    shownRef.current = suggestions;
    window.portalogia.syncAddressSuggestions({
      open: true,
      rect: { top: dropdownRect.top + DROPDOWN_GAP_PX, left: dropdownRect.left, width: dropdownRect.width },
      suggestions,
      selectedIndex: clampedIndex,
    });
  }, [isDropdownOpen, dropdownRect, suggestions, clampedIndex]);

  // Belt-and-suspenders close on unmount (this component remounts per tab
  // — see its `key` in App.tsx) — the effect above already syncs `open:
  // false` on the dropdown's own closed transition, but a tab switch while
  // it's open skips straight to unmount without that transition firing.
  useEffect(
    () => () => {
      window.portalogia.syncAddressSuggestions({ open: false, rect: null, suggestions: [], selectedIndex: 0 });
    },
    [],
  );

  const closeDropdown = (): void => {
    setIsFocused(false);
    inputRef.current?.blur();
  };

  const selectSuggestion = (suggestion: AddressSuggestionItem): void => {
    onNavigate(suggestion.url);
    setDraft(suggestion.url);
    closeDropdown();
  };

  // A row clicked in the overlay's own view reports back by index. Pressing it moves the keyboard to the overlay,
  // blurring this box, and the blur clears the history's matches — so by the time the index arrives the list here can
  // have changed. It's resolved against the list the overlay was last given (`shownRef`), never the current one.
  const selectRef = useRef(selectSuggestion);
  selectRef.current = selectSuggestion;
  useEffect(
    () =>
      window.portalogia.onAddressSuggestionSelected((index) => {
        const target = shownRef.current[index];
        if (target) {
          selectRef.current(target);
        }
      }),
    [],
  );

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    // URL mode: text that isn't an address goes nowhere. It stays in the field, and the bar says how to search it.
    if (refusesText && draft.trim() && !looksLikeUrl(draft)) {
      setShowNotUrlHint(true);
      setShakeKey((key) => key + 1);
      // A short side-to-side shake, played on the element itself so the field keeps its text, caret and focus.
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        containerRef.current?.animate(
          [
            { transform: 'translateX(0)' },
            { transform: 'translateX(-5px)' },
            { transform: 'translateX(5px)' },
            { transform: 'translateX(-3px)' },
            { transform: 'translateX(0)' },
          ],
          { duration: 280, easing: 'ease-out' },
        );
      }
      return;
    }
    onNavigate(draft);
    inputRef.current?.blur();
  };

  const canReachBookmark = canBookmark;
  const canReachMode = showModeToggle && !searchesExhausted;

  /**
   * Left and Right at the ends of the field move onto the bar's buttons, and back: Left with the caret at the start
   * reaches the bookmark star, Right with it at the end reaches the URL/Search toggle. The field keeps the keyboard
   * the whole time, so typing carries on from where the caret was.
   * @param event The key.
   * @returns Whether the key was taken.
   */
  const moveKeyTarget = (event: KeyboardEvent<HTMLInputElement>): boolean => {
    const left = event.key === 'ArrowLeft';
    if ((!left && event.key !== 'ArrowRight') || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) {
      return false;
    }
    const input = event.currentTarget;
    if (keyTarget !== null) {
      // On a button: the other way goes back into the field, the same way again stays put.
      event.preventDefault();
      if ((keyTarget === 'bookmark') !== left) {
        setKeyTarget(null);
      }
      setKeyHoverTick((tick) => tick + 1);
      return true;
    }
    if (input.selectionStart !== input.selectionEnd) {
      return false;
    }
    const caret = input.selectionStart ?? 0;
    if (left && caret === 0 && canReachBookmark) {
      event.preventDefault();
      setKeyTarget('bookmark');
      return true;
    }
    if (!left && caret === input.value.length && canReachMode) {
      event.preventDefault();
      setKeyTarget('mode');
      return true;
    }
    return false;
  };

  // The button the arrow keys reached shows its tooltip, and again after Enter changes what it says.
  useEffect(() => {
    showKeyboardTooltip(keyTarget === 'bookmark' ? bookmarkRef.current : keyTarget === 'mode' ? modeRef.current : null);
  }, [keyTarget, keyHoverTick, isBookmarked, addressMode]);

  // A button that goes away (or can't be used) while reached hands the keyboard back to the field.
  if ((keyTarget === 'bookmark' && !canReachBookmark) || (keyTarget === 'mode' && !canReachMode)) {
    setKeyTarget(null);
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (moveKeyTarget(event)) {
      return;
    }
    if (keyTarget !== null) {
      // Enter or Space presses the reached button; any other key goes back to the field and does its usual job.
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (keyTarget === 'bookmark') {
          onToggleBookmark();
        } else {
          setShowNotUrlHint(false);
          onToggleAddressMode();
        }
        setKeyHoverTick((tick) => tick + 1);
        return;
      }
      setKeyTarget(null);
    }
    if (event.key === 'Escape') {
      setDraft(url);
      closeDropdown();
      onEscape?.();
      return;
    }
    if (!isDropdownOpen) {
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSelectedIndex((index) => Math.min(index + 1, suggestions.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      // Up from the first row goes back to the field itself.
      setSelectedIndex((index) => Math.max(index - 1, -1));
    } else if (event.key === 'Enter') {
      // Nothing highlighted: the form submits what's typed.
      const target = suggestions[clampedIndex];
      if (target) {
        event.preventDefault();
        selectSuggestion(target);
      }
    }
  };

  const isUrl = draft.trim().length > 0 && looksLikeUrl(draft);
  // Typing in URL mode: the text turns bold once it's an address the bar will open.
  const showsValidUrl = isFocused && !inSearchMode && isUrl;
  // The idle bubble: a bookmarked page's saved name, else the site's domain.
  const bubbleText = pageLabel(url, bookmarks);
  const savedName = bookmarkName?.trim() ? bookmarkName : null;
  // Types itself in once, then its trailing dots loop; the accessible name stays static.
  const placeholder = useAnimatedPlaceholder(draft === '', refusesText ? 'Type a URL' : 'Search the internet');
  const modeTooltip = searchesExhausted
    ? `Search quota used up.${searchesResetAt ? ` Resets ${shortDate(searchesResetAt)}.` : ''} Searches go to Google until then.`
    : addressMode === 'search'
      ? `Search mode (${shortcutOf('toggleAddressMode')} for URLs only)`
      : `URL mode: type an address (${shortcutOf('toggleAddressMode')} to search)`;
  // A plain http: page is marked as Settings → Security says (SEC-015): an open padlock in the bubble, "Not secure" in
  // it, or no bubble at all, so the full address shows.
  const httpMarking = /^http:/i.test(url) ? settings.security.httpMarking : null;
  const showBubble = !isFocused && bubbleText !== null && httpMarking !== 'full';
  // While a page loads, a line runs around the domain chip; with no chip showing (typing, or an app page), around the
  // whole bar instead. Nothing is added beside the chip, so it never shifts sideways.
  const ringOnBubble = isLoading && showBubble;
  const ringOnBar = isLoading && !showBubble;

  return (
    <form
      ref={containerRef}
      className={`address-bar${ringOnBar ? ' address-bar--loading' : ''}${showModeToggle ? ' address-bar--with-mode' : ''}`}
      onSubmit={handleSubmit}
      // A press on the bar while the page loads stops the load (there's no Stop button); the press still goes on to
      // focus the field for typing. Its own buttons (the bookmark star) keep their own job.
      onMouseDown={(event) => {
        if (isLoading && event.button === 0 && !(event.target as Element).closest('button')) {
          onStop();
        }
      }}
      role="search"
      aria-busy={isLoading}
    >
      {/* The load's progress as the bar's own background, filling it from left to right behind everything in it. */}
      {shownProgress && (
        <span className={`address-bar__progress${shownProgress.leaving ? ' address-bar__progress--leaving' : ''}`} aria-hidden="true">
          <span className="address-bar__progress-fill" style={{ width: `${shownProgress.value}%` }} />
        </span>
      )}
      <button
        ref={bookmarkRef}
        type="button"
        className={`address-bar__bookmark hover-glow icon-hop chrome-tooltip${keyTarget === 'bookmark' ? ' hover-glow--key' : ''}`}
        data-hop="twinkle"
        onClick={onToggleBookmark}
        disabled={!canBookmark}
        aria-pressed={isBookmarked}
        aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
        data-tooltip={`${isBookmarked ? 'Remove bookmark' : 'Bookmark this page'} (${shortcutOf('bookmarkPage')})`}
      >
        <BookmarkStarIcon filled={isBookmarked} size={14} />
      </button>
      <span className="address-bar__field">
        <input
          ref={inputRef}
          className={`address-bar__input${showBubble ? ' address-bar__input--hidden' : ''}${
            showsValidUrl ? ' address-bar__input--valid-url' : ''
          }`}
          type="text"
          inputMode="url"
          value={draft}
          onChange={(event) => {
            setKeyTarget(null);
            setDraft(event.target.value);
            setSelectedIndex(-1);
            setShowNotUrlHint(false);
          }}
          // Deliberately no select-all on focus: the URL stays unhighlighted
          // when the bar is clicked into (it's only ever selected by the user).
          onFocus={() => {
            setIsFocused(true);
            setSelectedIndex(-1);
          }}
          onBlur={(event) => {
            // Clicking elsewhere clears any selection the user made, or its
            // highlight lingers (visibly, behind the bookmark bubble).
            event.currentTarget.setSelectionRange(0, 0);
            setIsFocused(false);
            setKeyTarget(null);
          }}
          onKeyDown={handleKeyDown}
          aria-label="Search the internet..."
          role="combobox"
          aria-expanded={isDropdownOpen}
          aria-autocomplete="list"
          placeholder={placeholder}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
        />
        {/* The URL itself is hidden (transparent text) while the bubble shows, not removed:
            the bubble ignores the mouse, so a click lands on the input, focuses it, and the real URL comes back. */}
        {showBubble && (
          <span
            className={`address-bar__bubble${savedName ? '' : ' address-bar__bubble--domain'}${ringOnBubble ? ' address-bar__bubble--loading' : ''}`}
            aria-hidden="true"
          >
            {httpMarking === 'icon' && (
              <span className="address-bar__not-secure" title="Not secure">
                <NotSecureIcon />
              </span>
            )}
            {httpMarking === 'text' && <span className="address-bar__not-secure">Not secure · </span>}
            {bubbleText}
          </span>
        )}
      </span>
      {/* The bytes loaded over the bytes to load, just left of the percentage, fading with it. */}
      {shownProgress && shownBytes && shownBytes.value.total > 0 && (
        <span
          className={`address-bar__bytes${shownProgress.leaving ? ' address-bar__progress--leaving' : ''}`}
          aria-label="Bytes loaded"
        >
          {/* What has arrived so far, counting up as it loads. */}
          {formatByteCount(shownBytes.value.loaded)}
        </span>
      )}
      {/* …and the same as a number at the bar's right end, held at 100% for a second once the page has loaded. */}
      {shownProgress && (
        <span
          className={`address-bar__percent${shownProgress.leaving ? ' address-bar__progress--leaving' : ''}`}
          role="progressbar"
          aria-label="Page loading"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={shownProgress.value}
        >
          {shownProgress.value}%
        </span>
      )}
      {/* Reload, at the bar's right end: shown only once the page has loaded and its percentage has gone, and then only
          while the pointer is over the bar and nothing is being typed in it (address-bar.css). */}
      {canReload && !isLoading && !shownProgress && (
        <button
          type="button"
          className="address-bar__reload hover-glow chrome-tooltip"
          // Taken by the press, not left with the button: focusing it would count as editing the bar, and hide it.
          onMouseDown={(event) => event.preventDefault()}
          onClick={onReloadOrStop}
          aria-label="Reload"
          data-tooltip={`Reload (${shortcutOf('reload')})`}
        >
          <ReloadIcon size={14} />
        </button>
      )}
      {/* Copy, just left of Reload and shown with it: the address in the bar to the clipboard. */}
      {canReload && !isLoading && !shownProgress && draft !== '' && tabId !== null && <CopyBarButton tabId={tabId} />}
      {/* After Enter on text that isn't an address in URL mode: how to search it instead. */}
      {showNotUrlHint && (
        <span className="address-bar__hint" role="status">
          Not a URL. Press {shortcutOf('toggleAddressMode')} to search
        </span>
      )}
      {/* The URL/Search toggle, at the bar's very end and always shown on a web tab (unlike Reload). */}
      {showModeToggle && (
        <button
          type="button"
          ref={modeRef}
          className={`address-bar__mode hover-glow icon-hop chrome-tooltip${addressMode === 'search' && !searchesExhausted ? ' address-bar__mode--search' : ''}${keyTarget === 'mode' ? ' hover-glow--key' : ''}`}
          // Taken by the press, as Reload's is, so the field keeps its text and focus.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setShowNotUrlHint(false);
            onToggleAddressMode();
          }}
          disabled={searchesExhausted}
          aria-pressed={addressMode === 'search' && !searchesExhausted}
          aria-label={addressMode === 'search' ? 'Search mode' : 'URL mode'}
          data-tooltip={modeTooltip}
        >
          <AddressModeIcon mode={searchesExhausted ? 'url' : addressMode} size={14} />
        </button>
      )}
    </form>
  );
}
