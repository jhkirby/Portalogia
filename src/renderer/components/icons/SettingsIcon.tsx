// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

interface SettingsIconProps {
  /** Edge length in px: the other toolbar icons' default, so it sits at the same visual size in `PageActions`. */
  readonly size?: number;
}

/** How many teeth the wheel has, and the radii of their tips and of the rim between them (in the 24-unit box). */
const TEETH = 8;
const TIP_RADIUS = 10;
const RIM_RADIUS = 7.4;
/** How much of each tooth's share of the turn its tip and base cover; the base is wider, so each tooth tapers. */
const TIP_SHARE = 0.22;
const BASE_SHARE = 0.36;

/**
 * The wheel's outline: for each tooth, up from the rim, across its tip and back down. Worked out once, rather than a
 * path copied from an icon set.
 */
const GEAR_PATH = (() => {
  const step = (2 * Math.PI) / TEETH;
  const point = (radius: number, angle: number): string =>
    `${(12 + radius * Math.cos(angle)).toFixed(2)} ${(12 + radius * Math.sin(angle)).toFixed(2)}`;
  const parts: string[] = [];
  for (let tooth = 0; tooth < TEETH; tooth += 1) {
    const middle = tooth * step - Math.PI / 2;
    parts.push(
      `${tooth === 0 ? 'M' : 'L'} ${point(RIM_RADIUS, middle - (BASE_SHARE * step) / 2)}`,
      `L ${point(TIP_RADIUS, middle - (TIP_SHARE * step) / 2)}`,
      `L ${point(TIP_RADIUS, middle + (TIP_SHARE * step) / 2)}`,
      `L ${point(RIM_RADIUS, middle + (BASE_SHARE * step) / 2)}`,
      // Along the rim to the next tooth.
      `A ${RIM_RADIUS} ${RIM_RADIUS} 0 0 1 ${point(RIM_RADIUS, middle + step - (BASE_SHARE * step) / 2)}`,
    );
  }
  return `${parts.join(' ')} Z`;
})();

/** A settings wheel: a toothed gear with a hole through its middle. `PageActions`' button for the settings popup. */
export function SettingsIcon({ size = 16 }: SettingsIconProps) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d={GEAR_PATH} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}
