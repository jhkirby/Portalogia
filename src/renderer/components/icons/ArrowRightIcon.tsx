// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

interface ArrowRightIconProps {
  /** Edge length in px: the same default as the other toolbar icons. */
  readonly size?: number;
}

/** An arrow pointing right inside a circle: the password box's submit button. */
export function ArrowRightIcon({ size = 22 }: ArrowRightIconProps) {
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
      <path d="M7 12h10M13 8l4 4-4 4" />
    </svg>
  );
}
