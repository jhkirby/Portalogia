// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-23

import { displayChord, effectiveBindings, type CommandId, type EffectiveBindings, type KeyOverrides } from '@shared/keybindings';

const isMac = navigator.platform.toLowerCase().includes('mac');

/** Maps a modifier's cross-platform name to its macOS glyph; anything absent here (the trailing key) passes through as-is. */
const MAC_SYMBOLS: Record<string, string> = {
  Shift: '⇧',
  Alt: '⌥',
};

/**
 * Formats an accelerator for display in a button's tooltip, matching each
 * platform's own convention — `⌘⇧F` on macOS, `Ctrl+Shift+F` elsewhere —
 * so a single call site doesn't need to know which OS it's running on.
 * @param keys The accelerator's modifiers and key after "CmdOrCtrl", e.g.
 *   `'B'` or `'Shift+F'`.
 * @returns The platform-appropriate shortcut string, e.g. `'Ctrl+B'` or `'⌘⇧F'`.
 */
export function formatShortcut(keys: string): string {
  if (!isMac) {
    return `Ctrl+${keys}`;
  }
  return `⌘${keys
    .split('+')
    .map((part) => MAC_SYMBOLS[part] ?? part)
    .join('')}`;
}

/**
 * Same as {@link formatShortcut}, but for an accelerator built on Alt
 * rather than CmdOrCtrl (e.g. back/forward's `Alt+Left`) — `⌥←` on macOS,
 * `Alt+←` elsewhere.
 * @param key The key after "Alt", e.g. `'←'`.
 * @returns The platform-appropriate shortcut string, e.g. `'Alt+←'` or `'⌥←'`.
 */
export function formatAltShortcut(key: string): string {
  return isMac ? `⌥${key}` : `Alt+${key}`;
}

// ── Settings → Keybindings ──────────────────────────────────────────────

let bindings: EffectiveBindings = effectiveBindings({});
let bindingsFor = '{}';

/**
 * Takes the user's keys (Settings → Keybindings) for every label `shortcutOf` gives from now on. Called as the app
 * renders (`useKeyOverrides`), before the components that show the labels do, so a change shows in the same render.
 * @param overrides `keybindings.overrides` from the settings.
 */
export function setKeyOverrides(overrides: KeyOverrides): void {
  const key = JSON.stringify(overrides);
  if (key !== bindingsFor) {
    bindings = effectiveBindings(overrides);
    bindingsFor = key;
  }
}

/** @returns Every command's keys, as the labels show them now. */
export function currentBindings(): EffectiveBindings {
  return bindings;
}

/**
 * A command's keys as a tooltip shows them ("Ctrl+K", or "⌘K" on a Mac): its first shortcut, the one the menu shows.
 * @param id The command.
 * @returns The keys, or "No Shortcut" if the user took them all away.
 */
export function shortcutOf(id: CommandId): string {
  const first = bindings.keys.get(id)?.[0];
  return first === undefined ? 'No Shortcut' : displayChord(first, isMac);
}
