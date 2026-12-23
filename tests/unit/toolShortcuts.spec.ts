// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-23

import { test, expect } from '@playwright/test';
import {
  chordOfInput,
  commandForChord,
  effectiveBindings,
  type ChordInput,
  type CommandScope,
} from '../../src/shared/keybindings';

type PhysicalKeyChord = ChordInput;

// The default keys (`@shared/keybindings`), which main matches key presses by (`KeyBindings`).
const DEFAULTS = effectiveBindings({});

/** The command a key press runs with the default keys, where it's pressed. */
function commandOf(input: ChordInput, scopes: readonly CommandScope[]): string | null {
  const chord = chordOfInput(input);
  return chord === null ? null : commandForChord(DEFAULTS, chord, scopes);
}

const TOOLS = ['laserPointer', 'pen', 'highlighter', 'comments', 'textBox', 'crop', 'elementSelector', 'revertAnnotations'];

/** Whether a key press is one of the toolbar tools' (Pan and Select aside). */
function isToolShortcut(input: ChordInput): boolean {
  return TOOLS.includes(commandOf(input, ['app']) ?? '');
}

/** Pan or Select, for Alt+1 and Alt+2. */
function pointerModeShortcut(input: ChordInput): 'pan' | 'select' | null {
  const command = commandOf(input, ['app']);
  return command === 'panTool' ? 'pan' : command === 'selectTool' ? 'select' : null;
}

/** Which tab (from 0) a number key picks, in the chrome. */
function tabNumberIndex(input: ChordInput): number | null {
  const command = commandOf(input, ['chrome']);
  return command?.startsWith('goToTab') ? Number(command.slice('goToTab'.length)) - 1 : null;
}

/** A key with the modifiers named in `held` down, the way Electron's `before-input-event` reports it. */
function chord(key: string, code: string, ...held: ('control' | 'meta' | 'alt' | 'shift')[]): PhysicalKeyChord {
  return {
    key,
    code,
    control: held.includes('control'),
    meta: held.includes('meta'),
    alt: held.includes('alt'),
    shift: held.includes('shift'),
  };
}

test.describe('isToolShortcut', () => {
  test('every tool key with Ctrl is a tool shortcut', () => {
    for (const key of ['i', 'p', 'j', 'm', 'e']) {
      expect(isToolShortcut(chord(key, ''))).toBe(false);
      expect(isToolShortcut(chord(key, '', 'control'))).toBe(true);
    }
  });

  test('Cmd counts the same as Ctrl', () => {
    expect(isToolShortcut(chord('j', 'KeyJ', 'meta'))).toBe(true);
  });

  test('crop and revert need Shift, and Shift turns the other tool keys into something else', () => {
    expect(isToolShortcut(chord('X', 'KeyX', 'control', 'shift'))).toBe(true);
    expect(isToolShortcut(chord('R', 'KeyR', 'control', 'shift'))).toBe(true);
    expect(isToolShortcut(chord('x', 'KeyX', 'control'))).toBe(false);
    expect(isToolShortcut(chord('r', 'KeyR', 'control'))).toBe(false);
    // Ctrl+Shift+P opens a PDF tab and Ctrl+Shift+M a note: not tools.
    expect(isToolShortcut(chord('P', 'KeyP', 'control', 'shift'))).toBe(false);
    expect(isToolShortcut(chord('M', 'KeyM', 'control', 'shift'))).toBe(false);
  });

  test('Alt takes a key out of the tools (Ctrl+Alt is AltGr on Windows)', () => {
    expect(isToolShortcut(chord('e', 'KeyE', 'control', 'alt'))).toBe(false);
    expect(isToolShortcut(chord('X', 'KeyX', 'control', 'alt', 'shift'))).toBe(false);
  });

  test('app shortcuts that are not tools are left alone', () => {
    // Digits are no tool's: Alt+1 and Alt+2 are the pointer modes.
    for (const key of ['w', 'n', 't', 'b', 'f', 'l', 'z', 'arrowleft', '1', '2', '3']) {
      expect(isToolShortcut(chord(key, '', 'control'))).toBe(false);
    }
  });
});

test.describe('pointerModeShortcut', () => {
  test('Alt+1 is Pan and Alt+2 is Select, by physical key', () => {
    expect(pointerModeShortcut(chord('1', 'Digit1', 'alt'))).toBe('pan');
    expect(pointerModeShortcut(chord('2', 'Digit2', 'alt'))).toBe('select');
    // Another layout's character on the same key still counts.
    expect(pointerModeShortcut(chord('&', 'Digit1', 'alt'))).toBe('pan');
  });

  test('needs Alt alone, and other digits are nothing', () => {
    expect(pointerModeShortcut(chord('1', 'Digit1'))).toBeNull();
    expect(pointerModeShortcut(chord('1', 'Digit1', 'control'))).toBeNull();
    expect(pointerModeShortcut(chord('1', 'Digit1', 'control', 'alt'))).toBeNull();
    expect(pointerModeShortcut(chord('!', 'Digit1', 'alt', 'shift'))).toBeNull();
    expect(pointerModeShortcut(chord('3', 'Digit3', 'alt'))).toBeNull();
  });
});

test.describe('tabNumberIndex', () => {
  test('1 to 9, on the number row or the keypad, pick the first to the ninth tab', () => {
    for (let n = 1; n <= 9; n += 1) {
      expect(tabNumberIndex(chord(`${n}`, `Digit${n}`))).toBe(n - 1);
      expect(tabNumberIndex(chord(`${n}`, `Numpad${n}`))).toBe(n - 1);
    }
  });

  test('only the bare key counts; 0 and the F-keys are nothing', () => {
    expect(tabNumberIndex(chord('0', 'Digit0'))).toBeNull();
    expect(tabNumberIndex(chord('F1', 'F1'))).toBeNull();
    expect(tabNumberIndex(chord('1', 'Digit1', 'control'))).toBeNull();
    expect(tabNumberIndex(chord('!', 'Digit1', 'shift'))).toBeNull();
    expect(tabNumberIndex(chord('1', 'Digit1', 'alt'))).toBeNull();
  });
});
