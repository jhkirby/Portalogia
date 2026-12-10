// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import type { CSSProperties } from 'react';
import type { WebResult } from '@shared/search';
import { BookmarkStarIcon } from '../icons';
import { RESULT_INDEX_ATTR, RESULT_STAR_ATTR, type ResultPart } from './useResultKeys';

/**
 * The website results: one row each, no column headers — a bookmark star, then the title (a link that opens in this
 * tab, or a new one with middle-click or Ctrl+click, as any link does) over the full address, and, for a page already
 * bookmarked, the name it's saved under at the right. The keyboard's highlight (`selected`, on the row or its star)
 * looks like the hover; the pointer moves it too, so there's only ever one.
 */
export function WebResults({
  results,
  bookmarks,
  onToggleBookmark,
  selected,
  selectedPart,
  onHover,
}: {
  readonly results: readonly WebResult[];
  /** Bookmarked addresses, each with the name it's saved under. */
  readonly bookmarks: ReadonlyMap<string, string>;
  readonly onToggleBookmark: (result: WebResult) => void;
  readonly selected: number | null;
  readonly selectedPart: ResultPart;
  readonly onHover: (index: number, part: ResultPart) => void;
}) {
  return (
    <ol className="search-web" aria-label="Websites">
      {results.map((result, index) => {
        const savedAs = bookmarks.get(result.url);
        const isBookmarked = savedAs !== undefined;
        const isSelected = index === selected;
        return (
          // Rows fade up into place one after another, as History's do (`--row-index`, capped in the stylesheet).
          <li
            key={result.url}
            className={`search-web__row${isSelected && selectedPart === 'main' ? ' search-web__row--selected' : ''}`}
            style={{ '--row-index': Math.min(index, 20) } as CSSProperties}
            {...{ [RESULT_INDEX_ATTR]: index }}
            onMouseMove={() => (!isSelected || selectedPart !== 'main') && onHover(index, 'main')}
          >
            <button
              type="button"
              className={`search-web__star hover-grow${isBookmarked ? ' search-web__star--on' : ''}${
                isSelected && selectedPart === 'star' ? ' search-web__star--selected' : ''
              }`}
              {...{ [RESULT_STAR_ATTR]: '' }}
              onClick={() => onToggleBookmark(result)}
              onMouseMove={(event) => {
                // The star has the highlight, not the row around it.
                event.stopPropagation();
                if (!isSelected || selectedPart !== 'star') {
                  onHover(index, 'star');
                }
              }}
              aria-pressed={isBookmarked}
              aria-label={isBookmarked ? `Remove bookmark: ${result.title}` : `Bookmark: ${result.title}`}
              title={isBookmarked ? 'Remove bookmark' : 'Bookmark'}
            >
              <BookmarkStarIcon filled={isBookmarked} size={16} />
            </button>
            <a className="search-web__link" href={result.url}>
              <span className="search-web__title">{result.title}</span>
              <span className="search-web__url">{result.url}</span>
              {isBookmarked && (
                <span className="search-web__saved-as" title="Saved in Bookmarks as">
                  {savedAs}
                </span>
              )}
            </a>
          </li>
        );
      })}
    </ol>
  );
}
