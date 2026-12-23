// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { SearchErrorReason, SearchQuota } from '@shared/search';
import { useAnimatedPlaceholder } from '../../hooks/useAnimatedPlaceholder';
import { BookmarkStarIcon } from '../icons';

/** The filter field's class: the page's `/` key finds the one shown by it. */
export const FILTER_INPUT_CLASS = 'search__filter-input';

/**
 * The bar under the category tabs: a filter field that narrows what's already loaded, on every keystroke, without
 * asking for anything, with the category's controls beside it (`before` and `after`). The field sits in the middle
 * of a three-column grid whose side columns share what's left equally, so it keeps the same place and width in
 * every category, whatever is beside it. Its placeholder types itself
 * out and its dots cycle, as the address bar's does. Escape leaves the field; Down moves on to the results.
 */
export function FilterBar({
  value,
  onChange,
  shown,
  total,
  before,
  after,
  onLeaveDown,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly shown: number;
  readonly total: number;
  readonly before?: ReactNode;
  readonly after?: ReactNode;
  /** Down was pressed in the field: the page selects the first result. */
  readonly onLeaveDown?: () => void;
}) {
  const placeholder = useAnimatedPlaceholder(value === '', 'Filter search results');

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.currentTarget.blur();
    } else if (event.key === 'ArrowDown' && onLeaveDown) {
      event.preventDefault();
      event.currentTarget.blur();
      onLeaveDown();
    }
  };

  return (
    <div className="search__toolbar">
      <div className="search__toolbar-side search__toolbar-side--before">{before}</div>
      <input
        className={FILTER_INPUT_CLASS}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        aria-label="Filter search results by title or address"
        aria-keyshortcuts="/"
        spellCheck={false}
      />
      <div className="search__toolbar-side search__toolbar-side--after">
        {after}
        {value.trim() !== '' && (
          <span className="search__filter-count" role="status">
            {shown} of {total}
          </span>
        )}
      </div>
    </div>
  );
}

/** Which website results show by bookmark: all of them, only bookmarked ones, or only ones not bookmarked. */
export type BookmarkFilter = 'all' | 'bookmarked' | 'unbookmarked';

/** Each state, what it shows, and the one a click moves to. */
const BOOKMARK_FILTER_STATES: Readonly<Record<BookmarkFilter, { readonly label: string; readonly next: BookmarkFilter }>> = {
  all: { label: 'All results', next: 'bookmarked' },
  bookmarked: { label: 'Bookmarked only', next: 'unbookmarked' },
  unbookmarked: { label: 'Not bookmarked only', next: 'all' },
};

/**
 * A three-state button left of the websites' filter field: each click moves on from all results, to bookmarked only,
 * to not bookmarked only, and back. Its star says which: half filled, filled, or an outline.
 */
export function BookmarkFilterButton({
  value,
  onChange,
}: {
  readonly value: BookmarkFilter;
  readonly onChange: (value: BookmarkFilter) => void;
}) {
  const { label, next } = BOOKMARK_FILTER_STATES[value];
  const clipId = useId();
  return (
    <button
      type="button"
      className={`search-bookmark-filter hover-grow search-bookmark-filter--${value}`}
      onClick={() => onChange(next)}
      aria-label={`Bookmarks: ${label}`}
      title={`${label} (click for ${BOOKMARK_FILTER_STATES[next].label.toLowerCase()})`}
      data-state={value}
    >
      {value === 'all' ? (
        // Half filled: both kinds of result.
        <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden="true">
          <clipPath id={clipId}>
            <rect x="0" y="0" width="12" height="24" />
          </clipPath>
          <path d="M12 2.5 L14.6 9.4 L21.5 12 L14.6 14.6 L12 21.5 L9.4 14.6 L2.5 12 L9.4 9.4 Z" fill="currentColor" clipPath={`url(#${clipId})`} />
          <path
            d="M12 2.5 L14.6 9.4 L21.5 12 L14.6 14.6 L12 21.5 L9.4 14.6 L2.5 12 L9.4 9.4 Z"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
        </svg>
      ) : (
        <BookmarkStarIcon filled={value === 'bookmarked'} size={16} />
      )}
    </button>
  );
}

/**
 * A drop-down drawn as the app's others are (`HistoryToolbar/UnitSelect`): a field-like button with a chevron, and
 * a list in the address suggestions' menu style. On this page the list can be the page's own HTML, since nothing is
 * layered over a tab's page; the chrome's has to go through an overlay. Opens on click or Up/Down; Up/Down/Home/End
 * move the highlight, Enter or Space chooses, Escape or leaving the button closes.
 */
export function FilterSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  /** The control's accessible name; not shown. */
  readonly label: string;
  readonly value: T;
  readonly options: readonly { readonly value: T; readonly label: string }[];
  readonly onChange: (value: T) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const listId = useId();
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  const open = (): void => {
    setActiveIndex(selectedIndex);
    setIsOpen(true);
  };

  const choose = (index: number): void => {
    const option = options[index];
    if (option && option.value !== value) {
      onChange(option.value);
    }
    setIsOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>): void => {
    if (event.key === 'Escape') {
      if (isOpen) {
        event.preventDefault();
        event.stopPropagation();
        setIsOpen(false);
      }
      return;
    }
    if (!isOpen) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        open();
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, options.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(options.length - 1);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      choose(activeIndex);
    }
  };

  return (
    <span className="search-select">
      <button
        type="button"
        className="search-select__button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listId : undefined}
        data-value={value}
        onClick={() => (isOpen ? setIsOpen(false) : open())}
        onBlur={() => setIsOpen(false)}
        onKeyDown={onKeyDown}
      >
        <span>{options[selectedIndex]?.label ?? ''}</span>
        <svg className="search-select__chevron" viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
          <path d="M2 4.2 6 8l4-3.8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {isOpen && (
        <ul id={listId} className="search-select__list" role="listbox" aria-label={label}>
          {options.map((option, index) => (
            <li
              key={option.value}
              role="option"
              aria-selected={option.value === value}
              className={`search-select__option${index === activeIndex ? ' search-select__option--active' : ''}`}
              // Chosen on press, before the button's blur closes the list; the button keeps focus.
              onMouseDown={(event) => {
                event.preventDefault();
                choose(index);
              }}
              onMouseEnter={() => setActiveIndex(index)}
            >
              {option.label}
            </li>
          ))}
        </ul>
      )}
    </span>
  );
}

/** A short date ("Jan 1") for quota messages. */
function shortDate(at: number | null): string {
  return at === null ? 'next month' : new Date(at).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
}

/**
 * Load more: one request for the next batch, appended. Hidden when there's no more. Says how many searches are left
 * once few are (and the plan reports a count at all).
 */
export function LoadMore({
  hasMore,
  loading,
  quota,
  onLoadMore,
}: {
  readonly hasMore: boolean;
  readonly loading: boolean;
  readonly quota: SearchQuota | null;
  readonly onLoadMore: () => void;
}) {
  if (!hasMore) {
    return <p className="search__end">End of results</p>;
  }
  const low = quota?.remaining !== null && quota?.remaining !== undefined && quota.remaining <= 50;
  return (
    <div className="search__more">
      <button type="button" className="search__more-button" onClick={onLoadMore} disabled={loading} aria-busy={loading}>
        {loading ? <span className="search__spinner" aria-hidden="true" /> : null}
        {loading ? 'Loading…' : 'Load more'}
        {low && !loading ? <span className="search__more-quota"> · {quota.remaining} searches left this month</span> : null}
      </button>
    </div>
  );
}

/**
 * Why a category couldn't be shown, in words, with what to do about it.
 * @param reason The reason main gave.
 * @param quota The month's quota, for when searching comes back.
 */
function errorText(reason: SearchErrorReason, quota: SearchQuota | null): string {
  switch (reason) {
    case 'quota':
      return `This month's free searches are used up. Searching with Google until ${shortDate(quota?.resetsAt ?? null)}.`;
    case 'rate-limited':
      return 'Too many searches at once. Wait a moment and try again.';
    case 'not-in-plan':
      return "Your Brave Search API plan doesn't include this kind of result.";
    case 'bad-key':
      return "That key wasn't accepted.";
    case 'no-key':
      return 'No Brave Search API key is set.';
    case 'bad-response':
      return "The results came back in a form Portalogia couldn't read.";
    default:
      return "Couldn't reach Brave Search. Check your connection and try again.";
  }
}

/** A category's error: the message, and Retry (or, for the quota, Open in Google). */
export function SearchError({
  reason,
  quota,
  query,
  onRetry,
}: {
  readonly reason: SearchErrorReason;
  readonly quota: SearchQuota | null;
  readonly query: string;
  readonly onRetry: () => void;
}) {
  let action: ReactNode = (
    <button type="button" className="search__button" onClick={onRetry}>
      Retry
    </button>
  );
  if (reason === 'quota') {
    action = (
      <a className="search__button" href={`https://www.google.com/search?q=${encodeURIComponent(query)}`}>
        Open in Google
      </a>
    );
  } else if (reason === 'not-in-plan') {
    action = null;
  }
  return (
    <div className="search__message" role="alert">
      <p>{errorText(reason, quota)}</p>
      {action}
    </div>
  );
}

/** A loading line for a category's first batch. */
export function SearchLoading() {
  return (
    <div className="search__message" role="status" aria-live="polite">
      <span className="search__spinner" aria-hidden="true" /> Searching…
    </div>
  );
}
