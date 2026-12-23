// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

interface KeyboardIconProps {
  /** Edge length in px: the same default as the other toolbar icons. */
  readonly size?: number;
}

/** A keyboard with a row of keys and a space bar: the Keybindings settings. */
export function KeyboardIcon({ size = 16 }: KeyboardIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2.5" y="6" width="19" height="12" rx="2" />
      <path d="M6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M6 13h.01M18 13h.01M8 15h8" />
    </svg>
  );
}
