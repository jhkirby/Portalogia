// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-09

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { ImageResult } from '@shared/search';
import { markThumbFailed } from './VideoResults';

/** An image's width over its height, for the justified grid; a typical photo's when its size isn't known. */
function aspectOf(image: ImageResult): number {
  if (image.width && image.height) {
    return Math.min(4, Math.max(0.4, image.width / image.height));
  }
  return 1.5;
}

/**
 * The image results: a justified grid, like other search engines' — rows of even height, each image as wide as its
 * shape needs — showing thumbnails only, with nothing written beneath them.
 */
export function ImageGrid({
  images,
  onOpen,
}: {
  readonly images: readonly ImageResult[];
  readonly onOpen: (index: number) => void;
}) {
  return (
    <ul className="search-images" aria-label="Images">
      {images.map((image, index) => {
        const aspect = aspectOf(image);
        return (
          <li
            key={image.imageUrl}
            className="search-images__item"
            // Grows by its shape, from a base width at the row height: the rows come out justified with no script.
            style={{ flexGrow: aspect, flexBasis: `${Math.round(aspect * 180)}px` }}
          >
            <button type="button" className="search-images__button" onClick={() => onOpen(index)} aria-label={image.title}>
              <img src={image.thumbUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={markThumbFailed} />
            </button>
          </li>
        );
      })}
      {/* Takes up the last row's spare width, so its few images keep their height instead of stretching. */}
      <li className="search-images__filler" aria-hidden="true" />
    </ul>
  );
}

/** Words for a failed download. */
function downloadProblem(reason: string): string {
  switch (reason) {
    case 'too-large':
      return 'This image is too large to download (over 50 MB).';
    case 'not-image':
      return "That address didn't give back an image.";
    case 'write':
      return "Couldn't save it there.";
    default:
      return "Couldn't download this image.";
  }
}

/**
 * One image large in the middle of the page, over a dimmed backdrop: the full-size image (its thumbnail until that
 * arrives, and still the thumbnail if it can't), the address of the page it's from, Visit page, Download, and ✕ in
 * the top-right corner. ✕, Escape or a click on the backdrop closes it; ← and → step through the loaded images;
 * Tab stays inside it while it's open.
 */
export function ImageViewer({
  images,
  index,
  onClose,
  onStep,
}: {
  readonly images: readonly ImageResult[];
  readonly index: number;
  readonly onClose: () => void;
  readonly onStep: (index: number) => void;
}) {
  const image = images[index];
  const [fullLoaded, setFullLoaded] = useState(false);
  const [fullFailed, setFullFailed] = useState(false);
  const [downloadState, setDownloadState] = useState<'idle' | 'saving' | 'saved' | string>('idle');
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const opener = useRef<Element | null>(document.activeElement);

  useEffect(() => {
    setFullLoaded(false);
    setFullFailed(false);
    setDownloadState('idle');
  }, [index]);

  useEffect(() => {
    closeRef.current?.focus();
    const returnTo = opener.current;
    return () => {
      if (returnTo instanceof HTMLElement) {
        returnTo.focus();
      }
    };
  }, []);

  if (!image) {
    return null;
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      onStep(index - 1);
    } else if (event.key === 'ArrowRight' && index < images.length - 1) {
      event.preventDefault();
      onStep(index + 1);
    } else if (event.key === 'Tab') {
      // Keep the keyboard inside the viewer while it's open.
      const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button, a[href]') ?? []);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (first && last) {
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }
  };

  const download = async (): Promise<void> => {
    const api = window.portalogiaSearch;
    if (!api || downloadState === 'saving') {
      return;
    }
    setDownloadState('saving');
    const result = await api.downloadImage(image.imageUrl, image.title).catch(() => ({ ok: false as const, reason: 'network' }));
    if (result.ok) {
      setDownloadState('saved');
    } else {
      setDownloadState(result.reason === 'cancelled' ? 'idle' : result.reason);
    }
  };

  return (
    <div
      className="search-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={image.title}
      ref={dialogRef}
      onKeyDown={onKeyDown}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <button ref={closeRef} type="button" className="search-viewer__close" onClick={onClose} aria-label="Close image" title="Close (Esc)">
        ✕
      </button>
      {index > 0 && (
        <button type="button" className="search-viewer__step search-viewer__step--prev" onClick={() => onStep(index - 1)} aria-label="Previous image">
          ‹
        </button>
      )}
      {index < images.length - 1 && (
        <button type="button" className="search-viewer__step search-viewer__step--next" onClick={() => onStep(index + 1)} aria-label="Next image">
          ›
        </button>
      )}
      <figure className="search-viewer__figure">
        <div className="search-viewer__frame">
          {/* The thumbnail shows at once; the full image fades in over it once it has loaded. */}
          <img className="search-viewer__image" src={image.thumbUrl} alt="" referrerPolicy="no-referrer" />
          {!fullFailed && (
            <img
              key={image.imageUrl}
              className={`search-viewer__image search-viewer__image--full${fullLoaded ? ' search-viewer__image--shown' : ''}`}
              src={image.imageUrl}
              alt={image.title}
              referrerPolicy="no-referrer"
              onLoad={() => setFullLoaded(true)}
              onError={() => setFullFailed(true)}
            />
          )}
        </div>
        <figcaption className="search-viewer__caption">
          <span className="search-viewer__source" title={image.pageUrl}>
            {image.pageUrl}
          </span>
          {fullFailed && <span className="search-viewer__note">The full-size image couldn't load; showing the preview.</span>}
          <span className="search-viewer__actions">
            <a className="search__button" href={image.pageUrl}>
              Visit page
            </a>
            <button type="button" className="search__button search__button--primary" onClick={() => void download()} disabled={downloadState === 'saving'}>
              {downloadState === 'saving' ? 'Downloading…' : downloadState === 'saved' ? 'Saved' : 'Download'}
            </button>
          </span>
          {downloadState !== 'idle' && downloadState !== 'saving' && downloadState !== 'saved' && (
            <span className="search-viewer__note" role="alert">
              {downloadProblem(downloadState)}
            </span>
          )}
        </figcaption>
      </figure>
    </div>
  );
}
