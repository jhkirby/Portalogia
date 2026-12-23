// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-22

interface NotSecureIconProps {
  readonly size?: number;
}

/**
 * An open padlock: a plain `http:` page, in the address bar's idle bubble (Settings → Security → Mark plain http
 * pages, SEC-015). `LockIcon`'s shape with its shackle lifted, in the same stroke.
 */
export function NotSecureIcon({ size = 14 }: NotSecureIconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d="M8 10.5V6.5a4 4 0 0 1 7.6-1.7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="5" y="10.5" width="14" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 14.5v2.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
