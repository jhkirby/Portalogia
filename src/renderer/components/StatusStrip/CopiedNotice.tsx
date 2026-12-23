// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-12

import { useEffect, useState } from 'react';
import { formatByteCount } from '../../lib/formatBytes';

/** The DOM event a page's preload (or the chrome's) raises on `window` as main says something was copied. */
export const COPIED_EVENT = 'portalogia-copied';

/** How long the notice stays up after a copy, in ms. */
export const COPIED_NOTICE_MS = 3000;

/** One copy's notice: its size, and a count that starts the notice over when the next copy comes while it's up. */
interface Copied {
  readonly bytes: number;
  readonly count: number;
}

/**
 * How much was last copied, for `COPIED_NOTICE_MS` after the copy (main's `CopyNotifier`; the preload keeps the size on
 * `<html>`'s `data-copied-bytes`).
 * @returns The latest copy, or `null` once its time is up.
 */
export function useCopied(): Copied | null {
  const [copied, setCopied] = useState<Copied | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    const onCopied = (): void => {
      const bytes = Number(document.documentElement.dataset.copiedBytes);
      if (!Number.isFinite(bytes) || bytes <= 0) {
        return;
      }
      setCopied((current) => ({ bytes, count: (current?.count ?? 0) + 1 }));
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setCopied(null), COPIED_NOTICE_MS);
    };
    window.addEventListener(COPIED_EVENT, onCopied);
    return () => {
      window.removeEventListener(COPIED_EVENT, onCopied);
      window.clearTimeout(timer);
    };
  }, []);
  return copied;
}

/**
 * "Copied N bytes", in italics at a stat bar's right end, just left of the state badge (in its place where there's
 * none), for three seconds after a copy.
 * @param bytes The size of what was copied.
 * @returns The words, e.g. "Copied 1 byte", "Copied 42 bytes", "Copied 4.2 KB".
 */
export function copiedText(bytes: number): string {
  if (bytes < 1024) {
    return `Copied ${bytes} ${bytes === 1 ? 'byte' : 'bytes'}`;
  }
  return `Copied ${formatByteCount(bytes)}`;
}

/** The stat bar's notice of the last copy: see `useCopied` and `copiedText`. */
export function CopiedNotice() {
  const copied = useCopied();
  if (!copied) {
    return null;
  }
  return (
    // Keyed by the copy, so a second copy while it's up starts its fade over.
    <span key={copied.count} className="copied-notice" role="status">
      {copiedText(copied.bytes)}
    </span>
  );
}
