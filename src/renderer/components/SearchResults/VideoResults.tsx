// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import type { CSSProperties, SyntheticEvent } from 'react';
import type { VideoResult } from '@shared/search';
import { RESULT_INDEX_ATTR } from './useResultKeys';

/**
 * A thumbnail that couldn't load is hidden, leaving its box's plain placeholder, instead of Chromium's broken-image
 * icon. Shared with the image grid.
 * @param event The image's error event.
 */
export function markThumbFailed(event: SyntheticEvent<HTMLImageElement>): void {
  event.currentTarget.dataset['failed'] = 'true';
}

/**
 * The video results: a grid three boxes wide (fewer in a narrow window). Each box is one link to the video's page —
 * its title above, a large thumbnail, and the page's address below. The arrow keys move a highlight over the boxes
 * (`selected`), which looks like the hover.
 */
export function VideoResults({
  results,
  selected,
  onHover,
}: {
  readonly results: readonly VideoResult[];
  readonly selected: number | null;
  readonly onHover: (index: number) => void;
}) {
  return (
    <ul className="search-videos" aria-label="Videos">
      {results.map((result, index) => (
        <li
          key={result.url}
          className={`search-videos__item${index === selected ? ' search-videos__item--selected' : ''}`}
          style={{ '--row-index': Math.min(index, 20) } as CSSProperties}
          {...{ [RESULT_INDEX_ATTR]: index }}
          onMouseMove={() => index !== selected && onHover(index)}
        >
          <a className="search-videos__link" href={result.url}>
            <span className="search-videos__title">{result.title}</span>
            <span className="search-videos__thumb">
              {result.thumbUrl ? (
                <img src={result.thumbUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={markThumbFailed} />
              ) : (
                <span className="search-videos__no-thumb" aria-hidden="true">
                  ▶
                </span>
              )}
            </span>
            <span className="search-videos__url">{result.url}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
