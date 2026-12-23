// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { useEffect, useMemo, useState } from 'react';
import {
  chordOfInput,
  COMMAND_GROUPS,
  COMMANDS,
  conflictWith,
  displayChord,
  effectiveBindings,
  refusalFor,
  type CommandGroup,
  type CommandId,
  type CommandInfo,
  type EffectiveBindings,
  type KeyOverrides,
} from '@shared/keybindings';
import { ActionButton, SettingRow, SettingSection } from '../../SettingsControls';
import { useSettings } from '../../../hooks/useSettings';

const isMac = navigator.platform.toLowerCase().includes('mac');

/** A key cap's text. */
function cap(chord: string): string {
  return displayChord(chord, isMac);
}

/** Where a key is being recorded: which command, and which of its two keys (its count, for a new one). */
interface Recording {
  readonly id: CommandId;
  readonly index: number;
}

/**
 * The user's keys with one command's changed, and the key taken from any command that had it.
 * @param bindings The keys now.
 * @param overrides The user's choices now.
 * @param id The command.
 * @param keys Its keys from now on.
 */
function withKeys(
  bindings: EffectiveBindings,
  overrides: KeyOverrides,
  id: CommandId,
  keys: readonly string[],
): Record<string, readonly string[]> {
  const next: Record<string, readonly string[]> = { ...overrides, [id]: keys };
  for (const chord of keys) {
    const other = conflictWith(bindings, chord, id);
    if (other) {
      next[other.id] = (bindings.keys.get(other.id as CommandId) ?? []).filter((taken) => taken !== chord);
    }
  }
  return next;
}

/** Settings → Keybindings (settings.md, "Keybindings"): every shortcut, the keys the user chose, and the defaults. */
export function KeybindingsSettings() {
  const { settings, update } = useSettings();
  const overrides = settings.keybindings.overrides;
  const bindings = useMemo(() => effectiveBindings(overrides), [overrides]);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const save = (next: KeyOverrides): void => {
    // Stored as plain lists: the settings' own type has no `readonly`.
    void update('keybindings', {
      overrides: Object.fromEntries(Object.entries(next).map(([id, keys]) => [id, [...keys]])),
    });
  };

  return (
    <>
      {COMMAND_GROUPS.map((group) => (
        <GroupSection
          key={group}
          group={group}
          commands={COMMANDS.filter((command) => command.group === group)}
          bindings={bindings}
          overrides={overrides}
          recording={recording}
          onRecord={setRecording}
          onSave={save}
        />
      ))}
      <SettingSection title="All Shortcuts">
        <SettingRow
          id="keybindings.importExport"
          label="Import and export shortcuts"
          description={message ?? undefined}
        >
          <>
            <ActionButton
              onClick={() =>
                void window.portalogia.importKeybindings().then((result) => {
                  if (!result.ok) {
                    setMessage(result.message);
                  } else if (result.data) {
                    setMessage(`Imported from ${result.data}.`);
                  }
                })
              }
            >
              Import
            </ActionButton>
            <ActionButton
              onClick={() =>
                void window.portalogia.exportKeybindings().then((result) => {
                  if (!result.ok) {
                    setMessage(result.message);
                  } else if (result.data) {
                    setMessage(`Saved to ${result.data}.`);
                  }
                })
              }
            >
              Export
            </ActionButton>
          </>
        </SettingRow>
      </SettingSection>
    </>
  );
}

interface GroupSectionProps {
  readonly group: CommandGroup;
  readonly commands: readonly CommandInfo[];
  readonly bindings: EffectiveBindings;
  readonly overrides: KeyOverrides;
  readonly recording: Recording | null;
  readonly onRecord: (recording: Recording | null) => void;
  readonly onSave: (overrides: KeyOverrides) => void;
}

/** One group's commands, with a reset for the whole group once any of them is changed. */
function GroupSection({ group, commands, bindings, overrides, recording, onRecord, onSave }: GroupSectionProps) {
  if (commands.length === 0) {
    return null;
  }
  const changedHere = commands.filter((command) => command.id in overrides);
  return (
    <SettingSection title={group}>
      {commands.map((command) => (
        <CommandRow
          key={command.id}
          command={command}
          bindings={bindings}
          overrides={overrides}
          recording={recording?.id === command.id ? recording : null}
          onRecord={onRecord}
          onSave={onSave}
        />
      ))}
      {changedHere.length > 0 && (
        <SettingRow label={`Reset ${group.toLowerCase()} shortcuts`}>
          <ActionButton
            onClick={() => {
              const next = { ...overrides };
              for (const command of changedHere) {
                delete next[command.id];
              }
              onSave(next);
            }}
          >
            Reset {group}
          </ActionButton>
        </SettingRow>
      )}
    </SettingSection>
  );
}

interface CommandRowProps {
  readonly command: CommandInfo;
  readonly bindings: EffectiveBindings;
  readonly overrides: KeyOverrides;
  readonly recording: Recording | null;
  readonly onRecord: (recording: Recording | null) => void;
  readonly onSave: (overrides: KeyOverrides) => void;
}

/** A command: its key caps (click one to record new keys), "+" for a second, and × to take one away. */
function CommandRow({ command, bindings, overrides, recording, onRecord, onSave }: CommandRowProps) {
  const id = command.id as CommandId;
  const keys = bindings.keys.get(id) ?? [];
  const changed = id in overrides;
  const setKeys = (next: readonly string[]): void => onSave(withKeys(bindings, overrides, id, next));
  const description = bindings.displaced.has(id)
    ? keys.length === 0
      ? 'No shortcut: its default is in use.'
      : 'One default is in use by another command.'
    : undefined;

  return (
    <SettingRow
      id={`keybindings.${id}`}
      label={command.label}
      description={description}
      changed={changed}
      onReset={() => {
        const next = { ...overrides };
        delete next[id];
        onSave(next);
      }}
    >
      <span className="settings-keys">
        {keys.map((chord, index) =>
          recording?.index === index ? (
            <KeyRecorder
              key={chord}
              command={command}
              bindings={bindings}
              onKeep={(picked) => {
                onRecord(null);
                setKeys(
                  keys
                    .map((other, at) => (at === index ? picked : other))
                    .filter((c, at, all) => all.indexOf(c) === at),
                );
              }}
              onCancel={() => onRecord(null)}
            />
          ) : (
            <span key={chord} className="settings-keys__cap-group">
              <button
                type="button"
                className="settings-keys__cap"
                disabled={command.fixed === true}
                aria-label={`${command.label}: ${chord}. Change`}
                onClick={() => onRecord({ id, index })}
              >
                {cap(chord)}
              </button>
              {!command.fixed && (
                <button
                  type="button"
                  className="settings-keys__remove"
                  aria-label={`Remove ${chord} from ${command.label}`}
                  onClick={() => setKeys(keys.filter((other) => other !== chord))}
                >
                  ×
                </button>
              )}
            </span>
          ),
        )}
        {recording?.index === keys.length && (
          <KeyRecorder
            command={command}
            bindings={bindings}
            onKeep={(picked) => {
              onRecord(null);
              setKeys([...keys.filter((other) => other !== picked), picked]);
            }}
            onCancel={() => onRecord(null)}
          />
        )}
        {keys.length === 0 && recording === null && <span className="settings-keys__none">None</span>}
        {!command.fixed && keys.length < 2 && recording === null && (
          <button
            type="button"
            className="settings-keys__add"
            aria-label={`Add a shortcut to ${command.label}`}
            onClick={() => onRecord({ id, index: keys.length })}
          >
            +
          </button>
        )}
      </span>
    </SettingRow>
  );
}

interface KeyRecorderProps {
  readonly command: CommandInfo;
  readonly bindings: EffectiveBindings;
  readonly onKeep: (chord: string) => void;
  readonly onCancel: () => void;
}

/**
 * Records keys for a command: press them, then Enter keeps them (moving them from any command that had them) and
 * Escape cancels. While it listens, main and the menu leave every key to it (`setKeyRecording`).
 */
function KeyRecorder({ command, bindings, onKeep, onCancel }: KeyRecorderProps) {
  const [chord, setChord] = useState<string | null>(null);
  const refusal = chord === null ? null : refusalFor(chord, command.scope);
  const taken = chord === null || refusal ? null : conflictWith(bindings, chord, command.id as CommandId);

  useEffect(() => {
    window.portalogia.setKeyRecording(true);
    return () => window.portalogia.setKeyRecording(false);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      // Every key is the recorder's: none reaches the popup (whose Escape would close it) or the page behind.
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat || ['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) {
        return;
      }
      const plain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
      if (plain && event.key === 'Escape') {
        onCancel();
        return;
      }
      if (plain && event.key === 'Enter' && chord !== null) {
        if (!refusal) {
          onKeep(chord);
        }
        return;
      }
      setChord(
        chordOfInput({
          key: event.key,
          code: event.code,
          control: event.ctrlKey,
          meta: event.metaKey,
          alt: event.altKey,
          shift: event.shiftKey,
        }),
      );
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [chord, refusal, onKeep, onCancel]);

  return (
    <span className="settings-keys__recorder" role="status" aria-live="polite">
      <span
        className={`settings-keys__cap settings-keys__cap--recording${refusal || taken ? ' settings-keys__cap--taken' : ''}`}
      >
        {chord === null ? 'Press Keys' : cap(chord)}
      </span>
      {refusal && <span className="settings-keys__warning">{refusal}</span>}
      {taken && (
        <>
          <span className="settings-keys__warning">Used by {taken.label}. Replace?</span>
          <ActionButton onClick={() => chord !== null && onKeep(chord)}>Replace</ActionButton>
        </>
      )}
      {chord !== null && !refusal && !taken && <span className="settings-keys__hint">Enter to keep</span>}
      <ActionButton onClick={onCancel}>Cancel</ActionButton>
    </span>
  );
}
