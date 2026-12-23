// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-12

interface QrCodeIconProps {
  /** Edge length in px — matches the other tool icons' default. */
  readonly size?: number;
}

/** A QR code: its three corner squares and a scatter of modules — the toolbar's button to save one for the page. */
export function QrCodeIcon({ size = 16 }: QrCodeIconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
        <rect x="3.5" y="3.5" width="7" height="7" rx="1" />
        <rect x="13.5" y="3.5" width="7" height="7" rx="1" />
        <rect x="3.5" y="13.5" width="7" height="7" rx="1" />
      </g>
      <g fill="currentColor">
        <rect x="6" y="6" width="2" height="2" />
        <rect x="16" y="6" width="2" height="2" />
        <rect x="6" y="16" width="2" height="2" />
        <rect x="13" y="13" width="2.5" height="2.5" />
        <rect x="18" y="13" width="2.5" height="2.5" />
        <rect x="15.5" y="15.5" width="2.5" height="2.5" />
        <rect x="13" y="18" width="2.5" height="2.5" />
        <rect x="18" y="18" width="2.5" height="2.5" />
      </g>
    </svg>
  );
}
