// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

interface PortalogiaLogoProps {
  /** Edge length in px. */
  readonly size?: number;
}

/**
 * The app's logo's four-pointed star, without the icon's dark circle, drawn from the same shape as `resources/icon.png`
 * so it stays sharp at any size. It takes the text colour, so it reads in either theme.
 * Decorative: the app's name is always written beside it.
 */
export function PortalogiaLogo({ size = 64 }: PortalogiaLogoProps) {
  return (
    <svg className="portalogia-logo" viewBox="0 0 1024 1024" width={size} height={size} aria-hidden="true">
      <path d="M512 188L600 423L836 512L600 601L512 836L423 601L188 512L423 423Z" fill="currentColor" />
    </svg>
  );
}
