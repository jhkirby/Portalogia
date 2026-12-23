// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-23

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import {
  chordOfInput,
  commandForChord,
  COMMANDS,
  conflictWith,
  effectiveBindings,
  normalizeChord,
  refusalFor,
  scopesClash,
  toAccelerator,
  type CommandId,
} from '../../src/shared/keybindings';

const MENU_SOURCE = readFileSync(fileURLToPath(new URL('../../src/main/menu/buildMenu.ts', import.meta.url)), 'utf-8');

/** A key press, as Electron reports it. */
function press(key: string, code: string, ...held: ('control' | 'meta' | 'alt' | 'shift')[]) {
  return {
    key,
    code,
    control: held.includes('control'),
    meta: held.includes('meta'),
    alt: held.includes('alt'),
    shift: held.includes('shift'),
  };
}

test.describe('the command list', () => {
  test('every menu item takes its keys from a command, and no menu item keeps a fixed accelerator', () => {
    const ids = new Set<string>(COMMANDS.map((command) => command.id));
    const named = [...MENU_SOURCE.matchAll(/command: '(\w+)'/g)].map((match) => match[1]);
    // The Format submenu's entries: [label, action], each action a command.
    const format = [...MENU_SOURCE.matchAll(/\['[^']+', '(\w+)'\]/g)].map((match) => match[1]);
    expect(named.length).toBeGreaterThan(50);
    expect(format.length).toBe(22);
    for (const id of [...named, ...format]) {
      expect(ids.has(id!), `${id} is a command`).toBe(true);
    }
    // A new item with \`accelerator: '…'\` would bypass Settings → Keybindings.
    expect(MENU_SOURCE).not.toMatch(/accelerator: '/);
  });

  test('ids are unique, and each default is written the one way', () => {
    const ids = COMMANDS.map((command) => command.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const command of COMMANDS) {
      expect(command.defaults.length).toBeLessThanOrEqual(2);
      for (const chord of command.defaults) {
        expect(normalizeChord(chord), `${command.id}: ${chord}`).toBe(chord);
      }
    }
  });

  test('no two commands share a default where both could be pressed', () => {
    const seen = new Map<string, { id: string; scope: (typeof COMMANDS)[number]['scope'] }[]>();
    for (const command of COMMANDS) {
      for (const chord of command.defaults) {
        for (const other of seen.get(chord) ?? []) {
          expect(scopesClash(other.scope, command.scope), `${chord}: ${other.id} and ${command.id}`).toBe(false);
        }
        seen.set(chord, [...(seen.get(chord) ?? []), { id: command.id, scope: command.scope }]);
      }
    }
  });

  test('the shortcuts the app has always had are the defaults', () => {
    const keys = effectiveBindings({}).keys;
    expect(keys.get('searchTabs')).toEqual(['Ctrl+K']);
    expect(keys.get('reopenClosedTab')).toEqual(['Ctrl+T', 'Ctrl+Shift+T']);
    expect(keys.get('newWorkspace')).toEqual(['Ctrl+Shift+N', 'Ctrl+Q']);
    expect(keys.get('zoomIn')).toEqual(['Ctrl+=', 'Ctrl+Shift+=']);
    expect(keys.get('heading3')).toEqual(['Ctrl+Alt+3']);
    expect(keys.get('goToTab9')).toEqual(['9']);
  });
});

test.describe('chords', () => {
  test("Electron's spellings normalize, and a chord goes back to the menu's", () => {
    expect(normalizeChord('CmdOrCtrl+Shift+k')).toBe('Ctrl+Shift+K');
    expect(normalizeChord('shift+ctrl+alt+w')).toBe('Ctrl+Alt+Shift+W');
    expect(normalizeChord('CmdOrCtrl+Alt+Return')).toBe('Ctrl+Alt+Enter');
    expect(normalizeChord('Ctrl+')).toBeNull();
    expect(normalizeChord('Ctrl+Shift')).toBeNull();
    expect(normalizeChord('Ctrl+K+L')).toBeNull();
    expect(toAccelerator('Ctrl+Alt+Enter')).toBe('CmdOrCtrl+Alt+Return');
  });

  test('a key press is named by its physical key, whatever character it makes', () => {
    // AltGr (Ctrl+Alt) turns 2 into @; Shift turns . into >.
    expect(chordOfInput(press('@', 'Digit2', 'control', 'alt'))).toBe('Ctrl+Alt+2');
    expect(chordOfInput(press('>', 'Period', 'control', 'shift'))).toBe('Ctrl+Shift+.');
    expect(chordOfInput(press('+', 'NumpadAdd', 'control'))).toBe('Ctrl+=');
    expect(chordOfInput(press('k', 'KeyK', 'meta'))).toBe('Ctrl+K');
    expect(chordOfInput(press('ArrowLeft', 'ArrowLeft', 'alt'))).toBe('Alt+Left');
    expect(chordOfInput(press('Shift', 'ShiftLeft', 'shift'))).toBeNull();
  });
});

test.describe('the user’s keys', () => {
  test('an override is used, and taking it away goes back to the default as it is now', () => {
    const changed = effectiveBindings({ searchTabs: ['Ctrl+Shift+K'] });
    expect(changed.keys.get('searchTabs')).toEqual(['Ctrl+Shift+K']);
    expect(commandForChord(changed, 'Ctrl+Shift+K', ['app'])).toBe('searchTabs');
    expect(commandForChord(changed, 'Ctrl+K', ['app'])).toBeNull();
    expect(effectiveBindings({}).keys.get('searchTabs')).toEqual(['Ctrl+K']);
    // An empty list turns a command off.
    expect(effectiveBindings({ find: [] }).keys.get('find')).toEqual([]);
  });

  test('a default the user gave to another command is dropped from the one it came from', () => {
    const bindings = effectiveBindings({ searchTabs: ['Ctrl+F'] });
    expect(bindings.keys.get('find')).toEqual([]);
    expect(bindings.displaced.has('find')).toBe(true);
    expect(commandForChord(bindings, 'Ctrl+F', ['app'])).toBe('searchTabs');
    // Only where both can be pressed: a note's Bold keeps Ctrl+B when an app command takes it.
    const noted = effectiveBindings({ home: ['Ctrl+B'] });
    expect(noted.keys.get('bold')).toEqual(['Ctrl+B']);
    expect(commandForChord(noted, 'Ctrl+B', ['note', 'app'])).toBe('bold');
    expect(commandForChord(noted, 'Ctrl+B', ['app'])).toBe('home');
  });

  test('a clash is named, so Settings can offer to move the key', () => {
    const bindings = effectiveBindings({});
    expect(conflictWith(bindings, 'Ctrl+F', 'searchTabs')?.id).toBe('find');
    expect(conflictWith(bindings, 'Ctrl+Shift+K', 'searchTabs')).toBeNull();
    expect(conflictWith(bindings, 'Ctrl+K', 'searchTabs' as CommandId)).toBeNull();
  });

  test('reserved and plain keys are refused, in a choice and in a stored override alike', () => {
    expect(refusalFor('Ctrl+C', 'app')).toMatch(/Copy/);
    expect(refusalFor('Alt+F4', 'app')).toMatch(/Windows/);
    expect(refusalFor('K', 'app')).toMatch(/Ctrl or Alt/);
    expect(refusalFor('F6', 'app')).toBeNull();
    expect(refusalFor('5', 'chrome')).toBeNull();
    expect(effectiveBindings({ find: ['Ctrl+V', 'Ctrl+Alt+F'] }).keys.get('find')).toEqual(['Ctrl+Alt+F']);
    // Alt+F4 stays Windows' own: an override for Close Window is ignored.
    expect(effectiveBindings({ closeWindow: ['Ctrl+Alt+Q'] }).keys.get('closeWindow')).toEqual(['Alt+F4']);
  });
});
