// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

interface TraceIconProps {
  /** Edge length in px. */
  readonly size?: number;
}

/**
 * Three hops joined by a path — the address bar's Trace button (site tracing). Same stroke and box as `ReloadIcon`,
 * beside which it sits.
 */
export function TraceIcon({ size = 16 }: TraceIconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="5" cy="17.5" r="2.3" />
      <circle cx="12" cy="7" r="2.3" />
      <circle cx="19" cy="15.5" r="2.3" />
      <path d="M6.3 15.5l4.4-6.5" />
      <path d="M13.5 8.9l4.2 4.7" />
    </svg>
  );
}
