// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { useEffect, useRef, useState } from 'react';
import { accentFluidPalette, startFluid, type FluidColor } from '@shared/dom/fluidSim';
import { startWindFog } from '@shared/dom/windFog';
import '../../styles/components/fluid-background.css';
import { ACCENT_STORAGE_KEY, DEFAULT_ACCENT, readStoredAccent } from '../../lib/accentStorage';
import { readThemeColors, THEME_COLORS_STORAGE_KEY } from '../../lib/themeColors';

/** The app's accent, as the colour picker last set it (shared storage), each channel 0–1. */
function storedAccent(): FluidColor {
  const { r, g, b } = readStoredAccent() ?? DEFAULT_ACCENT;
  return [r / 255, g / 255, b / 255];
}

/**
 * The fluid filling an empty note or PDF tab (`startFluid`): stirred by the pointer, rippling where it's clicked, in
 * the accent's colour. Fills its positioned parent, behind whatever else is in it. Only while the page has the keyboard
 * (its frame lit in the accent): otherwise it fades away and leaves the pointer alone. Under it, always, a light grey
 * fog drifts through on its own (`startWindFog`).
 */
export function FluidBackground() {
  const hostRef = useRef<HTMLDivElement>(null);
  // Settings → Color → Moving backgrounds, as the chrome stored it; off leaves the page plain.
  const [enabled, setEnabled] = useState(() => readThemeColors().backgroundsEnabled);
  useEffect(() => {
    const onStorage = (event: StorageEvent): void => {
      if (event.key === THEME_COLORS_STORAGE_KEY) {
        setEnabled(readThemeColors().backgroundsEnabled);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !enabled) {
      return;
    }
    // The accent's own colour, following it as it's changed in another window (a `storage` event).
    let palette = accentFluidPalette(storedAccent());
    const onStorage = (event: StorageEvent): void => {
      if (event.key === ACCENT_STORAGE_KEY) {
        palette = accentFluidPalette(storedAccent());
      }
    };
    window.addEventListener('storage', onStorage);
    // The pointer comes from the whole empty page, not this layer, which lets it through to what's above.
    const stop = startFluid(host, {
      palette: () => palette,
      events: host.parentElement ?? host,
      active: () => document.hasFocus(),
    });
    // Under it, a light grey fog drifting through on its own, focus or not (put first, so the fluid paints over it).
    const stopFog = startWindFog(host);
    return () => {
      window.removeEventListener('storage', onStorage);
      stop();
      stopFog();
    };
  }, [enabled]);

  return <div ref={hostRef} className="fluid-background" aria-hidden="true" />;
}
