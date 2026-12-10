// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-09

interface GoogleIconProps {
  /** Edge length in px — the other toolbar icons' default. */
  readonly size?: number;
}

/**
 * The toolbar's "search with Google" button: a plain letter G in the app's own line style, in the current colour.
 * Deliberately not Google's logo (its colours or shape), only a letter that says which engine the button picks.
 */
export function GoogleIcon({ size = 16 }: GoogleIconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 8.2A7.5 7.5 0 1 0 19.5 12h-7" />
    </svg>
  );
}
