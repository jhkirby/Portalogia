// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

interface AutofillIconProps {
  /** Edge length in px — matches the other tool icons' default. */
  readonly size?: number;
  /** Crosses it out: autofill is off for the tab. */
  readonly off?: boolean;
}

/**
 * A password box (a field with dots in it), crossed out when autofill is off — `TabActions`' toolbar button for
 * filling saved secrets into the tab's pages. Drawn in the same stroke as `ShieldIcon` beside it.
 */
export function AutofillIcon({ size = 16, off = false }: AutofillIconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <rect x="3" y="7" width="18" height="10" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="8" cy="12" r="1.2" fill="currentColor" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
      <circle cx="16" cy="12" r="1.2" fill="currentColor" />
      {off && <path d="M4 20 20 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />}
    </svg>
  );
}
