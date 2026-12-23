// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-23

import {
  chordOfInput,
  commandForChord,
  effectiveBindings,
  type ChordInput,
  type CommandId,
  type CommandScope,
  type EffectiveBindings,
  type KeyOverrides,
} from '@shared/keybindings';

/**
 * The keys each command has now (Settings → Keybindings over `@shared/keybindings`' defaults), for main's own key
 * handling: the shortcuts a page or a text box could otherwise keep, which `TabManager` checks itself rather than
 * through a menu accelerator. Worked out again only when the user's choices change.
 */
export class KeyBindings {
  private cachedFor = '';
  private cached: EffectiveBindings = effectiveBindings({});

  /** @param overrides Reads `keybindings.overrides` from the settings, as they are now. */
  public constructor(private readonly overrides: () => KeyOverrides) {}

  /** @returns Every command's keys now. */
  public bindings(): EffectiveBindings {
    const overrides = this.overrides();
    const key = JSON.stringify(overrides);
    if (key !== this.cachedFor) {
      this.cached = effectiveBindings(overrides);
      this.cachedFor = key;
    }
    return this.cached;
  }

  /**
   * The command a key press runs.
   * @param input The key press.
   * @param scopes Where it was pressed, the first that has the chord winning: `['note', 'app']` in a note being
   *   edited, `['chrome', 'app']` in the chrome, `['app']` in a page.
   * @returns The command, or `null` if the keys are no command's there.
   */
  public commandFor(input: ChordInput, scopes: readonly CommandScope[] = ['app']): CommandId | null {
    const chord = chordOfInput(input);
    return chord === null ? null : commandForChord(this.bindings(), chord, scopes);
  }

  /**
   * Whether a key press is one of these commands', in the app's scope.
   * @param input The key press.
   * @param ids The commands.
   * @returns The one it is, or `null`.
   */
  public oneOf<T extends CommandId>(input: ChordInput, ids: readonly T[], scopes?: readonly CommandScope[]): T | null {
    const command = this.commandFor(input, scopes);
    return command !== null && (ids as readonly CommandId[]).includes(command) ? (command as T) : null;
  }
}

/** Whether Settings → Keybindings is recording a key: every window's chrome then keeps every key it's given. */
let recording = false;

/**
 * Starts or stops recording a key (Settings → Keybindings' key recorder). While on, `TabManager` takes no key the
 * chrome is given, so the key pressed reaches the recorder rather than running the command it has now.
 * @param on On or off.
 */
export function setKeyRecording(on: boolean): void {
  recording = on;
}

/** @returns Whether a key is being recorded. */
export function isRecordingKey(): boolean {
  return recording;
}
