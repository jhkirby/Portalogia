// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-22

import { createContext, useContext } from 'react';
import type { SearchEngine, SearchQuota } from '@shared/search';

/** What the categories need of the window around the popup that isn't a setting of its own. */
export interface SettingsPopupWindow {
  /** General → Search: the toolbar's Google button's state, which this row switches too. */
  readonly searchEngine: SearchEngine;
  readonly setSearchEngine: (engine: SearchEngine) => void;
  readonly searchQuota: SearchQuota;
  /** Closes the popup (a row whose action opens something over it, such as Licences). */
  readonly close: () => void;
}

export const SettingsPopupContext = createContext<SettingsPopupWindow | null>(null);

/** @returns The window around the popup. Only inside `SettingsPopup`. */
export function useSettingsPopupWindow(): SettingsPopupWindow {
  const value = useContext(SettingsPopupContext);
  if (!value) {
    throw new Error('useSettingsPopupWindow is only for the Settings popup');
  }
  return value;
}
