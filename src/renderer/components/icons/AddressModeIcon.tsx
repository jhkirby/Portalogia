// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-09

import type { AddressMode } from '@shared/search';

interface AddressModeIconProps {
  /** Which mode the address bar is in: a chain link for URL mode, a magnifying glass for Search mode. */
  readonly mode: AddressMode;
  /** Edge length in px. */
  readonly size?: number;
}

/** The address bar's URL/Search toggle: the mode the bar is in now, drawn like `ReloadIcon` beside it. */
export function AddressModeIcon({ mode, size = 16 }: AddressModeIconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
      {mode === 'search' ? (
        <>
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m15.4 15.4 5.1 5.1" />
        </>
      ) : (
        <>
          <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4l-1.1 1.1" />
          <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.1-1.1" />
        </>
      )}
    </svg>
  );
}
