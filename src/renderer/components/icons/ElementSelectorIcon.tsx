// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-12

interface ElementSelectorIconProps {
  /** Edge length in px, matching the other tool icons. */
  readonly size?: number;
}

/** A dashed element outline with a pointer arrow on its corner: the Tools sidebar's Element Selector. */
export function ElementSelectorIcon({ size = 16 }: ElementSelectorIconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path
        d="M10 20H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="3 3"
      />
      <path
        d="M13 12.5 21 15.6l-3.6 1.4-1.4 3.6-3-8.1Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}
