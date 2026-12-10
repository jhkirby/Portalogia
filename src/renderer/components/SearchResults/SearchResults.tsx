// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  imageSizeOf,
  matchesResultFilter,
  parseSearchPageUrl,
  searchPageUrl,
  type ImageFormat,
  type ImageResult,
  type ImageSize,
  type SearchBookmark,
  type SearchCategory,
  type SearchQuota,
  type SearchTime,
  type VideoResult,
  type WebResult,
} from '@shared/search';
import { ConnectBrave } from './ConnectBrave';
import { ImageGrid, ImageViewer } from './ImageResults';
import {
  BookmarkFilterButton,
  FilterBar,
  FilterSelect,
  LoadMore,
  SearchError,
  SearchLoading,
  type BookmarkFilter,
} from './SearchControls';
import { useCategoryResults } from './useCategoryResults';
import { useResultKeys } from './useResultKeys';
import { VideoResults } from './VideoResults';
import { WebResults } from './WebResults';

/** The category tabs, in order, with their labels. */
const TABS: readonly { readonly category: SearchCategory; readonly label: string }[] = [
  { category: 'web', label: 'Websites' },
  { category: 'images', label: 'Images' },
  { category: 'videos', label: 'Videos' },
];

const TIME_OPTIONS: readonly { readonly value: SearchTime; readonly label: string }[] = [
  { value: 'any', label: 'Any time' },
  { value: 'day', label: 'Past day' },
  { value: 'week', label: 'Past week' },
  { value: 'month', label: 'Past month' },
  { value: 'year', label: 'Past year' },
];

const SIZE_OPTIONS: readonly { readonly value: ImageSize; readonly label: string }[] = [
  { value: 'any', label: 'Any size' },
  { value: 'large', label: 'Large' },
  { value: 'medium', label: 'Medium' },
  { value: 'icon', label: 'Icon' },
];

const TYPE_OPTIONS: readonly { readonly value: ImageFormat | 'any'; readonly label: string }[] = [
  { value: 'any', label: 'Any type' },
  { value: 'jpg', label: 'JPG' },
  { value: 'png', label: 'PNG' },
  { value: 'gif', label: 'GIF' },
  { value: 'webp', label: 'WebP' },
  { value: 'svg', label: 'SVG' },
];

/** Stable empty lists, so the filtered lists' memos don't recompute while nothing is loaded. */
const NO_WEB: readonly WebResult[] = [];
const NO_VIDEOS: readonly VideoResult[] = [];
const NO_IMAGES: readonly ImageResult[] = [];

/** Bookmarks by address, with the name each is saved under. */
function bookmarkMap(bookmarks: readonly SearchBookmark[]): ReadonlyMap<string, string> {
  return new Map(bookmarks.map((bookmark) => [bookmark.url, bookmark.title]));
}

/** F1, F2 and F3: the three categories, in the tabs' order (main lets these three reach this page). */
const CATEGORY_KEYS: Readonly<Record<string, SearchCategory>> = { F1: 'web', F2: 'images', F3: 'videos' };

/** Whether the page has a key to search with: unknown until main answers, then yes, no, or refused. */
type KeyState = 'unknown' | 'ok' | 'missing' | 'refused';

/**
 * The search results page (`portalogia://search/?q=…&type=…`), shown in the browser tab itself so Back, Forward and
 * Reload work as on any page. Three categories, each fetched only when opened: Websites (rows of title and full
 * address, with a bookmark star and a filter bar), Images (a justified grid with size, type and — where Brave can —
 * no time filter, and a centred viewer) and Videos (a grid three wide, with a filter bar). Load more asks for one
 * more batch; nothing loads on its own as the page scrolls. No Brave branding is shown.
 */
export function SearchResults() {
  const initial = useMemo(() => parseSearchPageUrl(window.location.href), []);
  const query = initial?.query ?? '';
  const [category, setCategory] = useState<SearchCategory>(initial?.category ?? 'web');
  const [keyState, setKeyState] = useState<KeyState>('unknown');
  const [quota, setQuota] = useState<SearchQuota | null>(null);
  const [bookmarks, setBookmarks] = useState<ReadonlyMap<string, string>>(new Map());
  const [bookmarkFilter, setBookmarkFilter] = useState<BookmarkFilter>('all');
  const [webFilter, setWebFilter] = useState('');
  const [videoFilter, setVideoFilter] = useState('');
  const [imageSize, setImageSize] = useState<ImageSize>('any');
  const [imageType, setImageType] = useState<ImageFormat | 'any'>('any');
  const [imageFilter, setImageFilter] = useState('');
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const { state, load } = useCategoryResults(query);

  const refreshStatus = useCallback(async (): Promise<boolean> => {
    const api = window.portalogiaSearch;
    if (!api) {
      return false;
    }
    const status = await api.status().catch(() => null);
    if (!status) {
      return false;
    }
    setQuota(status.quota);
    setKeyState((previous) => (status.hasKey ? 'ok' : previous === 'refused' ? 'refused' : 'missing'));
    return status.hasKey;
  }, []);

  const refreshBookmarks = useCallback(() => {
    void window.portalogiaSearch
      ?.bookmarks()
      .then((list) => setBookmarks(bookmarkMap(list)))
      .catch(() => undefined);
  }, []);

  // The title History and the tab show, the accent, and the first look: is there a key, and what's bookmarked.
  useEffect(() => {
    document.title = query ? `${query} — Search` : 'Search';
    // The app's theme colour: this page's origin can't read the chrome's stored accent, so main gives it.
    const applyAccent = (): void => {
      const accent = window.portalogiaSearch?.accent();
      if (accent) {
        document.documentElement.style.setProperty('--color-accent-rgb', `${accent.r}, ${accent.g}, ${accent.b}`);
      }
    };
    applyAccent();
    void refreshStatus();
    refreshBookmarks();
    // A bookmark or theme colour changed in the chrome while this page waited shows when it's looked at again.
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') {
        applyAccent();
        refreshBookmarks();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', refreshBookmarks);
    // A bookmark saved from the popup (or changed anywhere else) arrives as it happens.
    const unsubscribe = window.portalogiaSearch?.onBookmarksChanged((list) => setBookmarks(bookmarkMap(list)));
    return () => {
      unsubscribe?.();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', refreshBookmarks);
    };
  }, [query, refreshStatus, refreshBookmarks]);

  // The shown category, fetched the first time it's opened (and again only by Load more or a time change).
  const current = state[category];
  useEffect(() => {
    if (keyState === 'ok' && query && current.loaded === null && current.loading === null && current.error === null) {
      void load(category);
    }
  }, [keyState, query, category, current.loaded, current.loading, current.error, load]);

  // After any answer the quota may have moved; a refused key sends the page back to the Connect form.
  useEffect(() => {
    if (current.error === 'bad-key') {
      setKeyState('refused');
    } else if (current.error === 'no-key') {
      setKeyState('missing');
    }
    if (current.loading === null) {
      void refreshStatus();
    }
  }, [current.error, current.loading, refreshStatus]);

  const switchCategory = useCallback(
    (next: SearchCategory): void => {
      setCategory(next);
      setViewerIndex(null);
      // The address follows the tab shown, so Reload and Back come back to it; no new history entry is made.
      window.history.replaceState(null, '', searchPageUrl(query, next));
    },
    [query],
  );

  // F1–F3 pick a category from anywhere on the page, the filter field included.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const next = CATEGORY_KEYS[event.key];
      if (next && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
        event.preventDefault();
        if (!event.repeat) {
          switchCategory(next);
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [switchCategory]);

  const toggleBookmark = (result: WebResult): void => {
    void window.portalogiaSearch
      ?.toggleBookmark(result.title, result.url)
      .then((list) => setBookmarks(bookmarkMap(list)))
      .catch(() => undefined);
  };

  const webResults = state.web.loaded?.items ?? NO_WEB;
  const shownWeb = useMemo(
    () =>
      webResults.filter(
        (result) =>
          matchesResultFilter(result, webFilter) &&
          (bookmarkFilter === 'all' || bookmarks.has(result.url) === (bookmarkFilter === 'bookmarked')),
      ),
    [webResults, webFilter, bookmarkFilter, bookmarks],
  );
  const videoResults = state.videos.loaded?.items ?? NO_VIDEOS;
  const shownVideos = useMemo(
    () => videoResults.filter((result) => matchesResultFilter(result, videoFilter)),
    [videoResults, videoFilter],
  );
  const imageResults = state.images.loaded?.items ?? NO_IMAGES;
  const shownImages = useMemo(
    () =>
      imageResults.filter(
        (image) =>
          (imageSize === 'any' || imageSizeOf(image.width, image.height) === imageSize) &&
          (imageType === 'any' || image.format === imageType) &&
          matchesResultFilter({ title: image.title, url: image.pageUrl }, imageFilter),
      ),
    [imageResults, imageSize, imageType, imageFilter],
  );

  // The keyboard's highlight runs over the website rows or the video boxes, whichever is shown.
  const keyed = category === 'web' ? shownWeb : category === 'videos' ? shownVideos : [];
  const { selected, part, select } = useResultKeys({
    count: keyed.length,
    listKey: `${category}:${webFilter}:${bookmarkFilter}:${videoFilter}:${keyed.length}`,
    enabled: viewerIndex === null && keyState === 'ok',
  });

  if (!query) {
    return (
      <main className="search">
        <div className="search__message">Type a search in the address bar, in Search mode.</div>
      </main>
    );
  }

  const body = (): ReactNode => {
    if (keyState === 'unknown') {
      return null;
    }
    if (keyState === 'missing' || keyState === 'refused') {
      return (
        <ConnectBrave
          refused={keyState === 'refused'}
          onSaved={() => {
            setKeyState('ok');
            void load(category);
          }}
        />
      );
    }

    // The bar under the tabs, kept while results load or come back empty, so a filter can always be changed back.
    // Time is sent to Brave, so changing it is a new search; Brave can't filter images by time.
    const time = (
      <FilterSelect label="Time" value={current.time} options={TIME_OPTIONS} onChange={(next) => void load(category, { time: next })} />
    );
    const toolbar =
      category === 'web' ? (
        <FilterBar
          value={webFilter}
          onChange={setWebFilter}
          shown={shownWeb.length}
          total={webResults.length}
          before={<BookmarkFilterButton value={bookmarkFilter} onChange={setBookmarkFilter} />}
          after={time}
          onLeaveDown={() => shownWeb.length > 0 && select(0)}
        />
      ) : category === 'videos' ? (
        <FilterBar
          value={videoFilter}
          onChange={setVideoFilter}
          shown={shownVideos.length}
          total={videoResults.length}
          after={time}
          onLeaveDown={() => shownVideos.length > 0 && select(0)}
        />
      ) : (
        <FilterBar
          value={imageFilter}
          onChange={setImageFilter}
          shown={shownImages.length}
          total={imageResults.length}
          before={<FilterSelect label="Size" value={imageSize} options={SIZE_OPTIONS} onChange={setImageSize} />}
          after={<FilterSelect label="Type" value={imageType} options={TYPE_OPTIONS} onChange={setImageType} />}
        />
      );

    return (
      <>
        {toolbar}
        {results()}
      </>
    );
  };

  /** The shown category's results, or why there are none. */
  const results = (): ReactNode => {
    if (current.loading === 'first') {
      return <SearchLoading />;
    }
    if (current.error && current.error !== 'bad-key' && current.error !== 'no-key' && !current.loaded) {
      return <SearchError reason={current.error} quota={quota} query={query} onRetry={() => void load(category)} />;
    }
    const loaded = current.loaded;
    if (!loaded) {
      return null;
    }
    if (loaded.items.length === 0) {
      return (
        <div className="search__message">
          No results for “{query}”{current.time === 'any' ? '' : ' in that time'}.
        </div>
      );
    }
    const more = (
      <>
        {current.error && <SearchError reason={current.error} quota={quota} query={query} onRetry={() => void load(category, { more: true })} />}
        <LoadMore hasMore={loaded.hasMore} loading={current.loading === 'more'} quota={quota} onLoadMore={() => void load(category, { more: true })} />
      </>
    );
    const noMatch = <div className="search__message">No loaded results match the filter.</div>;
    if (category === 'web') {
      return (
        <>
          {shownWeb.length === 0 ? (
            noMatch
          ) : (
            <WebResults
              results={shownWeb}
              bookmarks={bookmarks}
              onToggleBookmark={toggleBookmark}
              selected={selected}
              selectedPart={part}
              onHover={select}
            />
          )}
          {more}
        </>
      );
    }
    if (category === 'videos') {
      return (
        <>
          {shownVideos.length === 0 ? noMatch : <VideoResults results={shownVideos} selected={selected} onHover={(index) => select(index)} />}
          {more}
        </>
      );
    }
    return (
      <>
        {shownImages.length === 0 ? noMatch : <ImageGrid images={shownImages} onOpen={setViewerIndex} />}
        {more}
        {viewerIndex !== null && (
          <ImageViewer images={shownImages} index={viewerIndex} onClose={() => setViewerIndex(null)} onStep={setViewerIndex} />
        )}
      </>
    );
  };

  return (
    <main className="search">
      <header className="search__header">
        <h1 className="search__query">“{query}”</h1>
        <nav className="search__tabs" role="tablist" aria-label="Result type">
          {TABS.map((tab) => (
            <button
              key={tab.category}
              type="button"
              role="tab"
              className={`search__tab${tab.category === category ? ' search__tab--active' : ''}`}
              aria-selected={tab.category === category}
              onClick={() => switchCategory(tab.category)}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </header>
      <section className="search__body" role="tabpanel">
        {body()}
      </section>
    </main>
  );
}
