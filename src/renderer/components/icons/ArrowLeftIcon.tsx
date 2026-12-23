// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

interface ArrowLeftIconProps {
  /** Edge length in px: the same default as the other toolbar icons. */
  readonly size?: number;
}

/** An arrow pointing left inside a circle: the password box's way back to the first step, in place of →. */
export function ArrowLeftIcon({ size = 22 }: ArrowLeftIconProps) {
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
      <circle cx="12" cy="12" r="10.5" />
      <path d="M17 12H7M11 8l-4 4 4 4" />
    </svg>
  );
}
