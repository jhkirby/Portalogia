// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-23

/**
 * Whether the Settings popup is open in this window (App marks `.app-shell` with `data-settings-open` while it is).
 * The toolbar's search boxes stand aside for Ctrl+/ then: it goes to the popup's own search box instead.
 */
export function isSettingsOpen(): boolean {
  return document.querySelector('.app-shell[data-settings-open]') !== null;
}
