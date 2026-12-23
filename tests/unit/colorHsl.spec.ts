// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-23

import { test, expect } from '@playwright/test';
import { hslToHsv, hsvToHsl, hsvToRgb } from '../../src/renderer/lib/color';
import { lightnessOf } from '../../src/shared/color';

// The colour wheel's square for a theme background works in HSL (lightness is what's limited) over the wheel's HSV.

test.describe('HSL ⇄ HSV', () => {
  test('a colour comes back unchanged, and keeps the lightness the square put it at', () => {
    const colours = [
      { h: 210, s: 0.5, l: 0.1 },
      { h: 30, s: 1, l: 0.9 },
      { h: 0, s: 0, l: 0.2 },
      { h: 120, s: 0.3, l: 0.85 },
    ];
    for (const hsl of colours) {
      const back = hsvToHsl(hslToHsv(hsl));
      expect(back.h).toBe(hsl.h);
      expect(back.s).toBeCloseTo(hsl.s, 6);
      expect(back.l).toBeCloseTo(hsl.l, 6);
      expect(lightnessOf(hsvToRgb(hslToHsv(hsl)))).toBeCloseTo(hsl.l, 2);
    }
  });

  test('black and white have no saturation', () => {
    expect(hsvToHsl({ h: 0, s: 0, v: 0 })).toEqual({ h: 0, s: 0, l: 0 });
    expect(hsvToHsl({ h: 0, s: 0, v: 1 })).toEqual({ h: 0, s: 0, l: 1 });
    expect(hslToHsv({ h: 0, s: 0.5, l: 0 })).toEqual({ h: 0, s: 0, v: 0 });
  });
});
