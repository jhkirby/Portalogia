// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { SettingsCategory } from '@shared/settings';
import { useSettings } from '../../hooks/useSettings';
import { SearchIcon } from '../icons';
import { ConfirmWordField } from '../SettingsControls';
import type { SearchEngine, SearchQuota } from '@shared/search';
import { useAnimatedPlaceholder } from '../../hooks/useAnimatedPlaceholder';
import { SettingsPopupContext, type SettingsPopupWindow } from './SettingsPopupContext';
import { SETTINGS_CATEGORY_LIST, searchSettings, type SettingSearchResult } from './categories';

interface SettingsPopupProps {
  /** A data URL of the tab's last frame, shown blurred behind the popup (see `BookmarkPopup`). */
  readonly previewImage: string | null;
  /** Closes it: the ×, Escape, or the toolbar's Settings button. A click outside does nothing: the rest of the window is disabled while it's open. */
  readonly onClose: () => void;
  /** The toolbar's Google button's state, for General → Search. */
  readonly searchEngine: SearchEngine;
  readonly setSearchEngine: (engine: SearchEngine) => void;
  readonly searchQuota: SearchQuota;
}

/** The inputs Escape takes the caret out of, rather than closing the popup. */
const TYPED_INPUT = /^(text|search|password|url|email|number)$/;

/** What Tab can reach inside the popup. */
const FOCUSABLE =
  'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/** How long a row found by search stays lit once it's scrolled to. Matches `.setting-row--flash`. */
const FLASH_MS = 1200;

function categoryOrDefault(id: string): SettingsCategory {
  return SETTINGS_CATEGORY_LIST.some((category) => category.id === id) ? (id as SettingsCategory) : 'general';
}

/**
 * The Settings popup (settings.md, "The Settings popup"), opened by the toolbar's wheel. It looks like the other
 * popups over the page (`BookmarkPopup`), whose frame it shares:
 *
 * - the categories down a panel on the left, with a search box above them; Up and Down move between them, Tab goes on
 *   into the open one, and the last one opened is opened again next time (`general.lastCategory`);
 * - the open category on the right, scrolling on its own under the fixed header;
 * - search lists matching rows from every category in its place; Enter or a click opens a row's category and lights it;
 * - a footer to reset the open category (RESET must be typed), and a reminder that every change is saved at once.
 *
 * Only ever mounted while open (see `App`).
 */
export function SettingsPopup({
  previewImage,
  onClose,
  searchEngine,
  setSearchEngine,
  searchQuota,
}: SettingsPopupProps) {
  const { settings, update, reset } = useSettings();
  const [categoryId, setCategoryId] = useState<SettingsCategory>(() =>
    categoryOrDefault(settings.general.lastCategory),
  );
  const [query, setQuery] = useState('');
  // Types itself in, then its dots loop, like the address bar's.
  const searchPlaceholder = useAnimatedPlaceholder(query === '', 'Search settings');
  // A row to scroll to and light once its category is showing.
  const [target, setTarget] = useState<string | null>(null);
  const contentRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const tabRefs = useRef(new Map<SettingsCategory, HTMLButtonElement>());
  const category = SETTINGS_CATEGORY_LIST.find((entry) => entry.id === categoryId) ?? SETTINGS_CATEGORY_LIST[0]!;
  const results = searchSettings(query);
  const searching = query.trim() !== '';
  const popupWindow = useMemo<SettingsPopupWindow>(
    () => ({ searchEngine, setSearchEngine, searchQuota, close: onClose }),
    [searchEngine, setSearchEngine, searchQuota, onClose],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Ctrl+/ (Focus Address Bar) comes here while the popup is open: the toolbar's boxes stand aside (`isSettingsOpen`).
  useEffect(
    () =>
      window.portalogia.onFocusAddressBar(() => {
        searchRef.current?.focus();
        searchRef.current?.select();
      }),
    [],
  );

  // Each category starts at its top.
  useLayoutEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
  }, [categoryId, searching]);

  useEffect(() => {
    if (!target || searching) {
      return undefined;
    }
    const row = contentRef.current?.querySelector<HTMLElement>(`[data-setting="${CSS.escape(target)}"]`);
    setTarget(null);
    if (!row) {
      return undefined;
    }
    row.scrollIntoView({ block: 'center' });
    row.classList.add('setting-row--flash');
    const timer = window.setTimeout(() => row.classList.remove('setting-row--flash'), FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [target, searching, categoryId]);

  const open = (id: SettingsCategory): void => {
    setCategoryId(id);
    if (id !== settings.general.lastCategory) {
      void update('general', { lastCategory: id });
    }
  };

  const openResult = (result: SettingSearchResult): void => {
    setQuery('');
    open(result.category.id);
    setTarget(result.id);
  };

  // Up and Down (and Home and End) move between categories, opening each as it's reached.
  const onPanelKey = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const index = SETTINGS_CATEGORY_LIST.findIndex((entry) => entry.id === categoryId);
    const last = SETTINGS_CATEGORY_LIST.length - 1;
    const next =
      event.key === 'ArrowDown'
        ? Math.min(index + 1, last)
        : event.key === 'ArrowUp'
          ? Math.max(index - 1, 0)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (next === null) {
      return;
    }
    event.preventDefault();
    const id = SETTINGS_CATEGORY_LIST[next]!.id;
    open(id);
    tabRefs.current.get(id)?.focus();
  };

  // The rest of the window is disabled while the popup is open (settings-popup.css), so Tab goes round inside it.
  const keepTabInside = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    // Escape in a box you type in only takes the caret out of it; Escape again, with the caret gone, closes the popup.
    if (event.key === 'Escape' && event.target instanceof HTMLInputElement && TYPED_INPUT.test(event.target.type)) {
      event.preventDefault();
      event.nativeEvent.stopImmediatePropagation();
      event.target.blur();
      return;
    }
    if (event.key !== 'Tab') {
      return;
    }
    const focusable = [...event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (element) => element.getClientRects().length > 0,
    );
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) {
      return;
    }
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <SettingsPopupContext.Provider value={popupWindow}>
      <div className="bookmark-popup__backdrop">
        {previewImage && <img className="bookmark-popup__preview" src={previewImage} alt="" aria-hidden="true" />}
        <div className="bookmark-popup__scrim" aria-hidden="true" />
        <div
          className="bookmark-popup settings-popup"
          role="dialog"
          aria-label="Settings"
          onKeyDown={keepTabInside}
        >
          <div className="bookmark-popup__header">
            <h2 className="bookmark-popup__title">Settings</h2>
            <button type="button" className="bookmark-popup__close hover-glow" onClick={onClose} aria-label="Close">
              ×
            </button>
          </div>
          <div className="settings-popup__body">
            <nav className="settings-popup__panel" aria-label="Settings categories">
              <label className="settings-popup__search">
                <SearchIcon />
                <input
                  ref={searchRef}
                  className="settings-popup__search-input"
                  type="search"
                  value={query}
                  placeholder={searchPlaceholder}
                  aria-label="Search settings"
                  spellCheck={false}
                  autoFocus
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && results[0]) {
                      event.preventDefault();
                      openResult(results[0]);
                    }
                  }}
                />
              </label>
              <div
                className="settings-popup__categories"
                role="tablist"
                aria-orientation="vertical"
                aria-label="Categories"
                onKeyDown={onPanelKey}
              >
                {SETTINGS_CATEGORY_LIST.map((entry) => {
                  const selected = !searching && entry.id === categoryId;
                  return (
                    <button
                      key={entry.id}
                      ref={(element) => {
                        if (element) {
                          tabRefs.current.set(entry.id, element);
                        } else {
                          tabRefs.current.delete(entry.id);
                        }
                      }}
                      type="button"
                      role="tab"
                      id={`settings-tab-${entry.id}`}
                      aria-selected={selected}
                      aria-controls="settings-content"
                      // One stop for the whole list: Tab from it goes on into the content.
                      tabIndex={entry.id === categoryId ? 0 : -1}
                      className={`settings-popup__category hover-glow${selected ? ' settings-popup__category--selected' : ''}`}
                      onClick={() => {
                        setQuery('');
                        open(entry.id);
                      }}
                    >
                      <entry.Icon />
                      <span className="settings-popup__category-title">{entry.title}</span>
                    </button>
                  );
                })}
              </div>
            </nav>
            <section
              ref={contentRef}
              id="settings-content"
              className="settings-popup__content"
              role="tabpanel"
              aria-labelledby={searching ? undefined : `settings-tab-${category.id}`}
              aria-label={searching ? 'Search results' : undefined}
              tabIndex={0}
            >
              {searching ? (
                <SearchResults query={query} results={results} onOpen={openResult} />
              ) : (
                <>
                  {category.Content ? (
                    <category.Content />
                  ) : (
                    <p className="settings-popup__empty">These settings are on their way.</p>
                  )}
                  {/* At the end of the category's own settings, scrolled to like them rather than pinned. */}
                  <div className="settings-popup__reset">
                    <span className="settings-popup__reset-label">Reset this category</span>
                    <ConfirmWordField action="Reset this category" word="RESET" onConfirm={() => void reset(categoryId)} />
                  </div>
                </>
              )}
            </section>
          </div>
        </div>
      </div>
    </SettingsPopupContext.Provider>
  );
}

interface SearchResultsProps {
  readonly query: string;
  readonly results: readonly SettingSearchResult[];
  readonly onOpen: (result: SettingSearchResult) => void;
}

/** Search's matches in place of a category: each row with the category it's in. */
function SearchResults({ query, results, onOpen }: SearchResultsProps) {
  if (results.length === 0) {
    return <p className="settings-popup__empty">No setting matches “{query.trim()}”.</p>;
  }
  return (
    <ul className="settings-popup__results" aria-label="Matching settings">
      {results.map((result) => (
        <li key={result.id}>
          <button type="button" className="settings-popup__result" onClick={() => onOpen(result)}>
            <span className="settings-popup__result-label">{result.label}</span>
            <span className="settings-popup__result-category">{result.category.title}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
