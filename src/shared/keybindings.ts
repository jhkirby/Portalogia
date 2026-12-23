// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-23

/**
 * Every keyboard shortcut in the app, by command, with its default keys (settings.md, "Keybindings"). The menu
 * (`buildMenu.ts`), main's own key handling (`KeyBindings`) and the chrome's tooltips (`useShortcuts`) all read their
 * keys from here, so a key the user changes in Settings changes everywhere at once.
 *
 * Keys are written as a chord: `Ctrl`, `Alt` and `Shift` in that order, then one key, joined by `+` ("Ctrl+Shift+K").
 * `Ctrl` stands for Cmd on a Mac, as Electron's `CmdOrCtrl` does. A key is a capital letter, a digit, `Left` / `Right`
 * / `Up` / `Down`, `Enter`, `Escape`, `Space`, `Tab`, `Backspace`, `Delete`, `Home`, `End`, `PageUp`, `PageDown`, `F1`
 * to `F24`, or one of `` = - / ` . , ; ' [ ] \ ``, named by the key itself, not the character Shift makes of it.
 */

/** Where a command's keys work, which decides what they can clash with. */
export type CommandScope =
  /** Anywhere in the app: the chrome, and a page that doesn't keep the key for itself. */
  | 'app'
  /** Only while the chrome itself has the keyboard (a plain digit picks a tab). Clashes with `app` keys too. */
  | 'chrome'
  /** Only in a note being edited: its formatting. Shares keys with `app` commands, as a note's editor always has. */
  | 'note';

export type CommandGroup =
  'File' | 'Tabs' | 'Workspaces' | 'Navigation' | 'View' | 'Tools' | 'Zoom' | 'Window' | 'Notes' | 'PDF';

export interface CommandInfo {
  readonly id: string;
  readonly label: string;
  readonly group: CommandGroup;
  /** Its keys until the user picks others: at most two. */
  readonly defaults: readonly string[];
  readonly scope: CommandScope;
  /** Shown but can't be changed (Alt+F4 is Windows' own). */
  readonly fixed?: boolean;
}

/** Ids, in menu order within each group. */
export const COMMANDS = [
  // ── File ──
  { id: 'newTab', label: 'New Tab', group: 'File', defaults: ['Ctrl+N'], scope: 'app' },
  { id: 'newWindow', label: 'New Window', group: 'File', defaults: ['Ctrl+Alt+N'], scope: 'app' },
  { id: 'openNewWindow', label: 'Open New Window', group: 'File', defaults: ['Ctrl+Shift+O'], scope: 'app' },
  // Ctrl+> on a US keyboard: Shift is what makes the `.` key a `>`.
  { id: 'newTerminal', label: 'New Terminal', group: 'File', defaults: ['Ctrl+Shift+.'], scope: 'app' },
  { id: 'newPdf', label: 'New PDF Viewer', group: 'File', defaults: ['Ctrl+Shift+P'], scope: 'app' },
  { id: 'newMarkdown', label: 'New Markdown Tab', group: 'File', defaults: ['Ctrl+Shift+M'], scope: 'app' },
  { id: 'newHistory', label: 'New History Tab', group: 'File', defaults: ['Ctrl+Shift+H'], scope: 'app' },
  { id: 'newBookmarks', label: 'New Bookmarks Tab', group: 'File', defaults: [], scope: 'app' },
  { id: 'newSecrets', label: 'New Secrets Tab', group: 'File', defaults: [], scope: 'app' },
  { id: 'openFile', label: 'Open File', group: 'File', defaults: ['Ctrl+O'], scope: 'app' },
  { id: 'bookmarkPage', label: 'Bookmark Page', group: 'File', defaults: ['Ctrl+Shift+B'], scope: 'app' },
  { id: 'qrCode', label: 'Create QR Code', group: 'File', defaults: ['Ctrl+Shift+Q'], scope: 'app' },
  { id: 'exportPdf', label: 'Export Page to PDF', group: 'File', defaults: [], scope: 'app' },

  // ── Tabs ──
  { id: 'duplicateTab', label: 'Duplicate Tab', group: 'Tabs', defaults: ['Ctrl+Shift+D'], scope: 'app' },
  {
    id: 'reopenClosedTab',
    label: 'Reopen Closed Tab',
    group: 'Tabs',
    defaults: ['Ctrl+T', 'Ctrl+Shift+T'],
    scope: 'app',
  },
  { id: 'closeTab', label: 'Close Tab', group: 'Tabs', defaults: ['Ctrl+W'], scope: 'app' },
  { id: 'closeAllTabs', label: 'Close All Tabs', group: 'Tabs', defaults: ['Ctrl+Shift+W'], scope: 'app' },
  { id: 'nextTab', label: 'Next Tab', group: 'Tabs', defaults: ['Ctrl+Right'], scope: 'app' },
  { id: 'previousTab', label: 'Previous Tab', group: 'Tabs', defaults: ['Ctrl+Left'], scope: 'app' },
  { id: 'searchTabs', label: 'Search Tabs', group: 'Tabs', defaults: ['Ctrl+K'], scope: 'app' },
  { id: 'splitScreen', label: 'Split Screen', group: 'Tabs', defaults: ['Ctrl+Alt+S'], scope: 'app' },
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(
    (n) =>
      ({
        id: `goToTab${n}`,
        label: `Go to Tab ${n}`,
        group: 'Tabs',
        defaults: [String(n)],
        scope: 'chrome',
      }) as const,
  ),

  // ── Workspaces ──
  {
    id: 'newWorkspace',
    label: 'New Workspace',
    group: 'Workspaces',
    defaults: ['Ctrl+Shift+N', 'Ctrl+Q'],
    scope: 'app',
  },
  { id: 'closeWorkspace', label: 'Close Workspace', group: 'Workspaces', defaults: ['Ctrl+Alt+W'], scope: 'app' },
  {
    id: 'closeAllWorkspaces',
    label: 'Close All Workspaces',
    group: 'Workspaces',
    defaults: ['Ctrl+Alt+Shift+W'],
    scope: 'app',
  },
  { id: 'nextWorkspace', label: 'Next Workspace', group: 'Workspaces', defaults: ['Ctrl+Down'], scope: 'app' },
  { id: 'previousWorkspace', label: 'Previous Workspace', group: 'Workspaces', defaults: ['Ctrl+Up'], scope: 'app' },
  { id: 'editWorkspace', label: 'Edit Workspace', group: 'Workspaces', defaults: ['Ctrl+Shift+E'], scope: 'app' },
  {
    id: 'workspaceImages',
    label: 'Workspace Images',
    group: 'Workspaces',
    defaults: ['Ctrl+Shift+S'],
    scope: 'app',
  },

  // ── Navigation ──
  { id: 'back', label: 'Back', group: 'Navigation', defaults: ['Alt+Left'], scope: 'app' },
  { id: 'forward', label: 'Forward', group: 'Navigation', defaults: ['Alt+Right'], scope: 'app' },
  { id: 'reload', label: 'Reload', group: 'Navigation', defaults: ['Ctrl+R'], scope: 'app' },
  { id: 'home', label: 'Home', group: 'Navigation', defaults: ['Ctrl+H'], scope: 'app' },
  { id: 'focusAddressBar', label: 'Focus Address Bar', group: 'Navigation', defaults: ['Ctrl+/'], scope: 'app' },
  {
    id: 'focusSearchBar',
    label: 'Search From Anywhere',
    group: 'Navigation',
    defaults: ['Ctrl+Shift+/'],
    scope: 'app',
  },
  {
    id: 'toggleAddressMode',
    label: 'Toggle URL / Search',
    group: 'Navigation',
    defaults: ['Ctrl+Shift+L'],
    scope: 'app',
  },
  {
    id: 'searchWithGoogle',
    label: 'Toggle Search With Google',
    group: 'Navigation',
    defaults: ['Ctrl+Alt+G'],
    scope: 'app',
  },
  { id: 'find', label: 'Find', group: 'Navigation', defaults: ['Ctrl+F'], scope: 'app' },

  // ── View ──
  { id: 'toggleSidebar', label: 'Toggle Sidebar', group: 'View', defaults: ['Ctrl+L'], scope: 'app' },
  { id: 'sidePanel', label: 'Toggle Side Panel', group: 'View', defaults: ['Ctrl+Alt+B'], scope: 'app' },
  { id: 'focusMode', label: 'Toggle Focus Mode', group: 'View', defaults: ['Ctrl+Shift+F'], scope: 'app' },
  { id: 'toggleTheme', label: 'Toggle Theme', group: 'View', defaults: ['Ctrl+D'], scope: 'app' },
  { id: 'traceSite', label: 'Trace Site', group: 'View', defaults: ['Ctrl+Alt+T'], scope: 'app' },
  {
    id: 'adBlockSite',
    label: 'Toggle Ad Blocker for This Site',
    group: 'View',
    defaults: ['Ctrl+Alt+A'],
    scope: 'app',
  },
  { id: 'focusTerminal', label: 'Go to the Terminal', group: 'View', defaults: ['Ctrl+`'], scope: 'app' },

  // ── Tools ──
  { id: 'panTool', label: 'Pan Tool', group: 'Tools', defaults: ['Alt+1'], scope: 'app' },
  { id: 'selectTool', label: 'Select Tool', group: 'Tools', defaults: ['Alt+2'], scope: 'app' },
  { id: 'laserPointer', label: 'Toggle Laser Pointer', group: 'Tools', defaults: ['Ctrl+I'], scope: 'app' },
  { id: 'pen', label: 'Toggle Pen', group: 'Tools', defaults: ['Ctrl+P'], scope: 'app' },
  { id: 'highlighter', label: 'Toggle Highlighter', group: 'Tools', defaults: ['Ctrl+J'], scope: 'app' },
  { id: 'comments', label: 'Toggle Comments', group: 'Tools', defaults: ['Ctrl+M'], scope: 'app' },
  { id: 'textBox', label: 'Toggle Text Box', group: 'Tools', defaults: ['Ctrl+E'], scope: 'app' },
  { id: 'crop', label: 'Toggle Crop', group: 'Tools', defaults: ['Ctrl+Shift+X'], scope: 'app' },
  {
    id: 'elementSelector',
    label: 'Toggle Element Selector',
    group: 'Tools',
    defaults: ['Ctrl+Shift+Y'],
    scope: 'app',
  },
  {
    id: 'revertAnnotations',
    label: 'Revert Annotations',
    group: 'Tools',
    defaults: ['Ctrl+Shift+R'],
    scope: 'app',
  },

  // ── Zoom ──
  { id: 'actualSize', label: 'Actual Size', group: 'Zoom', defaults: ['Ctrl+0'], scope: 'app' },
  { id: 'zoomIn', label: 'Zoom In', group: 'Zoom', defaults: ['Ctrl+=', 'Ctrl+Shift+='], scope: 'app' },
  { id: 'zoomOut', label: 'Zoom Out', group: 'Zoom', defaults: ['Ctrl+-', 'Ctrl+Shift+-'], scope: 'app' },
  { id: 'focusZoom', label: 'Focus Zoom', group: 'Zoom', defaults: ['Ctrl+Shift+0'], scope: 'app' },

  // ── Window ──
  { id: 'minimize', label: 'Minimize', group: 'Window', defaults: ['Ctrl+Alt+M'], scope: 'app' },
  { id: 'maximize', label: 'Maximize / Restore', group: 'Window', defaults: ['Ctrl+Alt+Enter'], scope: 'app' },
  { id: 'lock', label: 'Lock', group: 'Window', defaults: ['Ctrl+Alt+L'], scope: 'app' },
  { id: 'closeWindow', label: 'Close Window', group: 'Window', defaults: ['Alt+F4'], scope: 'app', fixed: true },

  // ── Notes ──
  { id: 'toggleNoteMode', label: 'Toggle Note View/Edit', group: 'Notes', defaults: ['Ctrl+Shift+G'], scope: 'app' },
  { id: 'closeFile', label: 'Close Open PDF or Note', group: 'Notes', defaults: ['Ctrl+Shift+C'], scope: 'app' },
  { id: 'bold', label: 'Bold', group: 'Notes', defaults: ['Ctrl+B'], scope: 'note' },
  { id: 'italic', label: 'Italic', group: 'Notes', defaults: ['Ctrl+I'], scope: 'note' },
  { id: 'highlight', label: 'Highlight', group: 'Notes', defaults: [], scope: 'note' },
  { id: 'inlineCode', label: 'Inline Code', group: 'Notes', defaults: [], scope: 'note' },
  { id: 'link', label: 'Make a Link', group: 'Notes', defaults: ['Ctrl+Shift+U'], scope: 'note' },
  ...[0, 1, 2, 3, 4, 5, 6].map(
    (n) =>
      ({
        id: `heading${n}`,
        label: n === 0 ? 'Normal Text' : `Heading ${n}`,
        group: 'Notes',
        defaults: [`Ctrl+Alt+${n}`],
        scope: 'note',
      }) as const,
  ),
  { id: 'orderedList', label: 'Numbered List', group: 'Notes', defaults: ['Ctrl+Shift+7'], scope: 'note' },
  { id: 'bulletList', label: 'Bulleted List', group: 'Notes', defaults: ['Ctrl+Shift+8'], scope: 'note' },
  { id: 'taskList', label: 'Checklist', group: 'Notes', defaults: ['Ctrl+Shift+9'], scope: 'note' },
  { id: 'callout', label: 'Callout', group: 'Notes', defaults: ['Ctrl+Alt+C'], scope: 'note' },
  { id: 'divider', label: 'Divider', group: 'Notes', defaults: ['Ctrl+Alt+D'], scope: 'note' },
  { id: 'code', label: 'Code Block', group: 'Notes', defaults: ['Ctrl+Shift+K'], scope: 'note' },
  { id: 'latex', label: 'LaTeX Block', group: 'Notes', defaults: ['Ctrl+Shift+L'], scope: 'note' },
  { id: 'table', label: 'Table', group: 'Notes', defaults: [], scope: 'note' },
  { id: 'image', label: 'Picture', group: 'Notes', defaults: ['Ctrl+Alt+I'], scope: 'note' },
  { id: 'html', label: 'Raw HTML', group: 'Notes', defaults: ['Ctrl+Alt+H'], scope: 'note' },

  // ── PDF ──
  { id: 'editPdfSections', label: 'Edit PDF Sections', group: 'PDF', defaults: ['Ctrl+Alt+E'], scope: 'app' },
] as const satisfies readonly CommandInfo[];

export type CommandId = (typeof COMMANDS)[number]['id'];

/** The groups, in the order the Settings list shows them. */
export const COMMAND_GROUPS: readonly CommandGroup[] = [
  'File',
  'Tabs',
  'Workspaces',
  'Navigation',
  'View',
  'Tools',
  'Zoom',
  'Window',
  'Notes',
  'PDF',
];

const BY_ID: ReadonlyMap<string, CommandInfo> = new Map(COMMANDS.map((command) => [command.id, command]));

/** @returns The command with this id, or `undefined`. */
export function commandInfo(id: string): CommandInfo | undefined {
  return BY_ID.get(id);
}

/** Keys the app never takes, and why: the editing keys every text box needs, and Windows' own. */
export const RESERVED: Readonly<Record<string, string>> = {
  'Ctrl+C': 'Copy',
  'Ctrl+V': 'Paste',
  'Ctrl+X': 'Cut',
  'Ctrl+Z': 'Undo',
  'Ctrl+Y': 'Redo',
  'Ctrl+A': 'Select all',
  'Ctrl+Shift+I': 'the developer tools',
  'Alt+F4': 'Windows, to close the window',
  Escape: 'leaving a box or a mode',
  'Shift+Escape': 'giving the keyboard back to the app',
};

// ── Chords ──────────────────────────────────────────────────────────────

const MODIFIER_NAMES: Readonly<Record<string, 'Ctrl' | 'Alt' | 'Shift'>> = {
  ctrl: 'Ctrl',
  control: 'Ctrl',
  cmd: 'Ctrl',
  command: 'Ctrl',
  cmdorctrl: 'Ctrl',
  commandorcontrol: 'Ctrl',
  meta: 'Ctrl',
  alt: 'Alt',
  option: 'Alt',
  shift: 'Shift',
};

const KEY_NAMES: Readonly<Record<string, string>> = {
  left: 'Left',
  arrowleft: 'Left',
  right: 'Right',
  arrowright: 'Right',
  up: 'Up',
  arrowup: 'Up',
  down: 'Down',
  arrowdown: 'Down',
  enter: 'Enter',
  return: 'Enter',
  escape: 'Escape',
  esc: 'Escape',
  space: 'Space',
  tab: 'Tab',
  backspace: 'Backspace',
  delete: 'Delete',
  del: 'Delete',
  insert: 'Insert',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  pagedown: 'PageDown',
  plus: '=',
};

const PUNCTUATION = new Set(['=', '-', '/', '`', '.', ',', ';', "'", '[', ']', '\\']);

/** The key part of a chord, written the one way, or `null` if it isn't one. */
function keyName(raw: string): string | null {
  if (/^[a-z0-9]$/i.test(raw)) {
    return raw.toUpperCase();
  }
  if (PUNCTUATION.has(raw)) {
    return raw;
  }
  const fn = /^f([1-9]|1[0-9]|2[0-4])$/i.exec(raw);
  if (fn) {
    return `F${fn[1]}`;
  }
  return KEY_NAMES[raw.toLowerCase()] ?? null;
}

/**
 * A chord written the one way this file uses: modifiers as `Ctrl`, `Alt`, `Shift` in that order, then the key.
 * Accepts Electron's spellings too (`CmdOrCtrl+Return`).
 * @param chord The chord as written.
 * @returns It normalized, or `null` if it isn't a chord (no key, two keys, or a key it doesn't know).
 */
export function normalizeChord(chord: string): string | null {
  // `+` splits the parts; a trailing `+` would be the key itself, which Electron calls `Plus` (here, `=`).
  const parts = chord.trim().split('+');
  const modifiers = new Set<string>();
  let key: string | null = null;
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed === '') {
      return null;
    }
    const modifier = MODIFIER_NAMES[trimmed.toLowerCase()];
    if (modifier) {
      modifiers.add(modifier);
      continue;
    }
    if (key !== null) {
      return null;
    }
    key = keyName(trimmed);
    if (key === null) {
      return null;
    }
  }
  if (key === null) {
    return null;
  }
  return [...(['Ctrl', 'Alt', 'Shift'] as const).filter((m) => modifiers.has(m)), key].join('+');
}

/** A key as Electron's `before-input-event` reports it (`Electron.Input`), or a DOM `KeyboardEvent`. */
export interface ChordInput {
  readonly key: string;
  readonly code: string;
  readonly control: boolean;
  readonly meta: boolean;
  readonly alt: boolean;
  readonly shift: boolean;
}

/** The physical keys that name their chord's key, whatever character the layout (or Shift, or AltGr) makes of them. */
const CODE_KEYS: Readonly<Record<string, string>> = {
  Equal: '=',
  NumpadAdd: '=',
  Minus: '-',
  NumpadSubtract: '-',
  Slash: '/',
  NumpadDivide: '/',
  Backquote: '`',
  Period: '.',
  NumpadDecimal: '.',
  Comma: ',',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Enter: 'Enter',
  NumpadEnter: 'Enter',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  Escape: 'Escape',
  Space: 'Space',
  Tab: 'Tab',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Insert: 'Insert',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
};

/**
 * The chord a key press makes. Named by the physical key (`code`), so Ctrl+Alt (AltGr on Windows) or Shift turning
 * the key into another character still finds the same chord, and the number pad's digits count as digits.
 * @param input The key press.
 * @returns The chord, or `null` for a modifier pressed alone or a key with no name here.
 */
export function chordOfInput(input: ChordInput): string | null {
  let key: string | null = null;
  const letter = /^Key([A-Z])$/.exec(input.code);
  const digit = /^(?:Digit|Numpad)([0-9])$/.exec(input.code);
  if (letter) {
    key = letter[1] ?? null;
  } else if (digit) {
    key = digit[1] ?? null;
  } else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(input.code)) {
    key = input.code;
  } else {
    key = CODE_KEYS[input.code] ?? (input.key.length === 1 ? keyName(input.key) : null);
  }
  if (key === null) {
    return null;
  }
  const parts: string[] = [];
  if (input.control || input.meta) {
    parts.push('Ctrl');
  }
  if (input.alt) {
    parts.push('Alt');
  }
  if (input.shift) {
    parts.push('Shift');
  }
  parts.push(key);
  return parts.join('+');
}

/**
 * A chord as Electron's menu takes it (`CmdOrCtrl+Return`).
 * @param chord A normalized chord.
 */
export function toAccelerator(chord: string): string {
  return chord
    .split('+')
    .map((part) => (part === 'Ctrl' ? 'CmdOrCtrl' : part === 'Enter' ? 'Return' : part))
    .join('+');
}

/**
 * Whether a chord could ever be a shortcut for a command of this scope: a reserved key never; a plain key (no Ctrl or
 * Alt) only for a `chrome` command or an F key, since anywhere else it's typing.
 * @param chord A normalized chord.
 * @param scope The command's scope.
 * @returns Why not, or `null` if it can.
 */
export function refusalFor(chord: string, scope: CommandScope): string | null {
  const reserved = RESERVED[chord];
  if (reserved) {
    return `Kept for ${reserved}.`;
  }
  const parts = chord.split('+');
  const key = parts[parts.length - 1] ?? '';
  const hasCtrlOrAlt = parts.includes('Ctrl') || parts.includes('Alt');
  if (!hasCtrlOrAlt && scope !== 'chrome' && !/^F\d+$/.test(key)) {
    return 'Needs Ctrl or Alt: on its own the key is for typing.';
  }
  return null;
}

/** Whether two commands' keys can be pressed in the same place, so the same chord can't belong to both. */
export function scopesClash(a: CommandScope, b: CommandScope): boolean {
  if (a === 'note' || b === 'note') {
    return a === b;
  }
  return true;
}

// ── Bindings ────────────────────────────────────────────────────────────

/** The user's choices: only the commands they changed, each its keys (an empty list turns it off). */
export type KeyOverrides = Readonly<Record<string, readonly string[]>>;

export interface EffectiveBindings {
  /** Each command's keys now. */
  readonly keys: ReadonlyMap<CommandId, readonly string[]>;
  /** Commands that lost a default to another command the user gave it to: Settings says so on the row. */
  readonly displaced: ReadonlySet<CommandId>;
}

/**
 * Each command's keys: the user's own where they chose some, otherwise the defaults. A default the user gave to
 * another command (whose scope clashes) is dropped from the command it came from, which then may have none.
 * Overrides for commands that no longer exist, or keys that aren't chords or are refused, are left out.
 * @param overrides `keybindings.overrides` from the settings.
 */
export function effectiveBindings(overrides: KeyOverrides): EffectiveBindings {
  const keys = new Map<CommandId, readonly string[]>();
  const displaced = new Set<CommandId>();
  // Every chord the user chose, with the commands they chose it for.
  const chosen: { chord: string; command: CommandInfo }[] = [];
  for (const command of COMMANDS as readonly CommandInfo[]) {
    const own = command.fixed ? undefined : overrides[command.id];
    if (own === undefined) {
      continue;
    }
    const valid = own
      .map(normalizeChord)
      .filter((chord): chord is string => chord !== null && refusalFor(chord, command.scope) === null);
    keys.set(command.id as CommandId, [...new Set(valid)]);
    for (const chord of valid) {
      chosen.push({ chord, command });
    }
  }
  for (const command of COMMANDS as readonly CommandInfo[]) {
    if (keys.has(command.id as CommandId)) {
      continue;
    }
    const kept = command.defaults.filter(
      (chord) =>
        !chosen.some(
          (taken) =>
            taken.chord === chord && taken.command.id !== command.id && scopesClash(taken.command.scope, command.scope),
        ),
    );
    if (kept.length < command.defaults.length) {
      displaced.add(command.id as CommandId);
    }
    keys.set(command.id as CommandId, kept);
  }
  return { keys, displaced };
}

/**
 * The other command a chord already belongs to, where pressing it for `commandId` would clash.
 * @param bindings The keys now.
 * @param chord A normalized chord.
 * @param commandId The command it's meant for.
 * @returns That command, or `null` if the chord is free for it.
 */
export function conflictWith(bindings: EffectiveBindings, chord: string, commandId: CommandId): CommandInfo | null {
  const scope = commandInfo(commandId)?.scope ?? 'app';
  for (const [id, chords] of bindings.keys) {
    const other = commandInfo(id);
    if (id !== commandId && other && chords.includes(chord) && scopesClash(other.scope, scope)) {
      return other;
    }
  }
  return null;
}

/**
 * The command a chord runs in a scope.
 * @param bindings The keys now.
 * @param chord The chord pressed.
 * @param scopes Where it was pressed: `note` first for a note being edited, so its formatting wins there.
 */
export function commandForChord(
  bindings: EffectiveBindings,
  chord: string,
  scopes: readonly CommandScope[],
): CommandId | null {
  for (const scope of scopes) {
    for (const [id, chords] of bindings.keys) {
      if (chords.includes(chord) && commandInfo(id)?.scope === scope) {
        return id;
      }
    }
  }
  return null;
}

/**
 * A chord as the app shows it: as written on Windows, with ⌘ ⌥ ⇧ on a Mac.
 * @param chord A normalized chord.
 * @param mac Whether to show it the Mac way.
 */
export function displayChord(chord: string, mac = false): string {
  if (!mac) {
    return chord;
  }
  const symbols: Readonly<Record<string, string>> = { Ctrl: '⌘', Alt: '⌥', Shift: '⇧' };
  return chord
    .split('+')
    .map((part) => symbols[part] ?? part)
    .join('');
}
