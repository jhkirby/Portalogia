// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { BrowserWindow, Menu, type MenuItemConstructorOptions } from 'electron';
import { toAccelerator, type CommandId } from '@shared/keybindings';
import type { AdBlocker } from '../adblock/AdBlocker';
import type { TabManager } from '../browser/TabManager';

/**
 * Builds and installs the application menu. Menu actions call straight
 * into the active window's `TabManager` — main already owns it, so
 * there's no need to round-trip through IPC just to reach the renderer
 * and back. Accelerators are also the only reliable way to reach some of
 * these actions (e.g. "Search Tabs") from the keyboard: the renderer's own
 * chrome window can lose OS focus to whichever tab's `WebContentsView` the
 * user last clicked into, so a renderer-level `keydown` listener would
 * miss keystrokes; a menu accelerator fires regardless of which view has
 * focus.
 * @param getTabManager Resolves the frontmost window's tab manager at
 *   click time (not build time), since that window can change over the
 *   menu's life.
 * @param getActiveTabId Resolves that window's currently active tab, also
 *   at click time.
 * @param onNewWindow Opens a brand-new window, seeded with its own new
 *   workspace (and that workspace's fresh home tab) rather than the
 *   restored session `launchWindow`'s default `onReady` would otherwise
 *   give it — see "New Window" below.
 * @param onOpenNewWindow Opens a new window on the next workspace no window
 *   shows yet, leaving the frontmost window untouched — see "Open New Window"
 *   below.
 * @param adBlocker The app-wide ad blocker, for the View menu's on/off switch.
 * @param onLock Covers every window until the password is given.
 * @param keysFor Each command's keys now (Settings → Keybindings): the menu is built again when they change.
 */
/**
 * A menu item as the template writes it: with the command whose keys it shows (Settings → Keybindings) in place of a
 * fixed accelerator. `withKeys` turns it into Electron's own.
 */
interface TemplateItem extends Omit<MenuItemConstructorOptions, 'submenu'> {
  readonly command?: CommandId;
  readonly submenu?: TemplateItem[];
}

/**
 * The template with each command's keys now: its first as the item's accelerator, and each other as a hidden copy of
 * the item (a hidden item's accelerator still works), so one action doesn't show twice. A display-only item
 * (`registerAccelerator: false`, whose keys `TabManager` takes itself) gets no copies.
 * @param items The template.
 * @param keysFor A command's keys now.
 */
function withKeys(items: readonly TemplateItem[], keysFor: (id: CommandId) => readonly string[]): MenuItemConstructorOptions[] {
  return items.flatMap((item): MenuItemConstructorOptions[] => {
    const { command, submenu, ...rest } = item;
    const resolved: MenuItemConstructorOptions = submenu ? { ...rest, submenu: withKeys(submenu, keysFor) } : rest;
    if (command === undefined) {
      return [resolved];
    }
    const [first, ...others] = keysFor(command);
    if (first === undefined) {
      return [resolved];
    }
    const copies =
      item.registerAccelerator === false
        ? []
        : others.map((chord): MenuItemConstructorOptions => {
            // A copy has no id: `getMenuItemById` finds the shown item.
            const copy = { ...resolved };
            delete copy.id;
            return { ...copy, accelerator: toAccelerator(chord), visible: false };
          });
    return [{ ...resolved, accelerator: toAccelerator(first) }, ...copies];
  });
}

/** The "Open New Window" item's id, for `main/index.ts` to enable it only while some workspace is open in no window. */
export const OPEN_NEW_WINDOW_MENU_ID = 'open-new-window';

export function buildMenu(
  getTabManager: () => TabManager | null,
  getActiveTabId: () => string | null,
  onNewWindow: () => void,
  onOpenNewWindow: () => void,
  adBlocker: AdBlocker,
  onLock: () => void,
  keysFor: (id: CommandId) => readonly string[],
): void {
  const template: TemplateItem[] = [
    {
      label: 'File',
      submenu: [
        {
          label: 'New Tab',
          command: 'newTab',
          click: () => getTabManager()?.createTabAndFocusAddressBar(),
        },
        {
          // Its own window entirely, not just a workspace in the current
          // one — a new workspace's fresh home tab (`createWorkspace`)
          // seeded into a new window (`onNewWindow`), rather than the
          // current window's shared workspace list.
          label: 'New Window',
          command: 'newWindow',
          click: () => onNewWindow(),
        },
        {
          // Greyed out, its shortcut with it, while every workspace is open in a window (`main/index.ts`).
          id: OPEN_NEW_WINDOW_MENU_ID,
          label: 'Open New Window',
          command: 'openNewWindow',
          click: () => onOpenNewWindow(),
        },
        {
          label: 'New Terminal',
          command: 'newTerminal',
          click: () => getTabManager()?.createTerminalTab(),
        },
        {
          label: 'New PDF Viewer',
          command: 'newPdf',
          click: () => getTabManager()?.createPdfTab(),
        },
        {
          label: 'New Markdown Tab',
          command: 'newMarkdown',
          click: () => getTabManager()?.createMarkdownTab(),
        },
        {
          // Does nothing unless the active tab is a Markdown note.
          label: 'Toggle Note View/Edit',
          command: 'toggleNoteMode',
          click: () => {
            const id = getActiveTabId();
            if (id) {
              getTabManager()?.toggleMarkdownMode(id);
            }
          },
        },
        {
          // The toolbar's Close button: does nothing unless the active tab is a PDF or Markdown tab with a file open.
          label: 'Close Open PDF or Note',
          command: 'closeFile',
          click: () => {
            const id = getActiveTabId();
            if (id) {
              getTabManager()?.closePdfFile(id);
              getTabManager()?.closeMarkdownFile(id);
            }
          },
        },
        {
          label: 'New History Tab',
          command: 'newHistory',
          click: () => getTabManager()?.createHistoryTab(),
        },
        {
          label: 'New Bookmarks Tab',
          command: 'newBookmarks',
          click: () => getTabManager()?.createBookmarksTab(),
        },
        {
          label: 'New Secrets Tab',
          command: 'newSecrets',
          click: () => getTabManager()?.createSecretsTab(),
        },
        {
          // Opens what the active tab shows: a PDF, a note, or a web page saved on the computer (each ignores the
          // others' kinds).
          label: 'Open File',
          command: 'openFile',
          click: () => {
            const id = getActiveTabId();
            if (id) {
              void getTabManager()?.openPdfFile(id);
              void getTabManager()?.openMarkdownFile(id);
              void getTabManager()?.openLocalPage(id);
            }
          },
        },
        {
          label: 'Duplicate Tab',
          command: 'duplicateTab',
          click: () => {
            const id = getActiveTabId();
            if (id) {
              getTabManager()?.duplicateTab(id);
            }
          },
        },
        {
          label: 'Reopen Closed Tab',
          command: 'reopenClosedTab',
          click: () => getTabManager()?.restoreLastClosedTab(),
        },
        {
          label: 'New Workspace',
          command: 'newWorkspace',
          click: () => getTabManager()?.createWorkspace(),
        },
        {
          label: 'Close Tab',
          command: 'closeTab',
          click: () => {
            const id = getActiveTabId();
            if (id) {
              getTabManager()?.closeSelectionOrTab(id);
            }
          },
        },
        {
          label: 'Close All Tabs',
          command: 'closeAllTabs',
          click: () => getTabManager()?.closeAllTabs(),
        },
        {
          // Deliberately a harder-to-hit combo than Close Tab, so
          // reaching for the wrong "close" shortcut doesn't quit the app —
          // `removeWorkspace` itself refuses to act on the last remaining
          // workspace, so this can never close the window either.
          label: 'Close Workspace',
          command: 'closeWorkspace',
          click: () => {
            const tabManager = getTabManager();
            tabManager?.removeSelectionOrActiveWorkspace();
          },
        },
        {
          label: 'Close All Workspaces',
          command: 'closeAllWorkspaces',
          click: () => getTabManager()?.closeAllWorkspaces(),
        },
        { type: 'separator' },
        {
          label: 'Bookmark Page',
          command: 'bookmarkPage',
          // As the bookmark star: the popup asks for the name first (or, if bookmarked already, it's taken off).
          click: () => getTabManager()?.requestBookmarkPopup(),
        },
        {
          label: 'Create QR Code',
          command: 'qrCode',
          click: () => {
            const id = getActiveTabId();
            if (id) {
              getTabManager()
                ?.saveQrCode(id)
                .catch((error: unknown) => console.error('[qr code] save failed:', error));
            }
          },
        },
        {
          label: 'Export Page to PDF…',
          command: 'exportPdf',
          click: () => {
            const id = getActiveTabId();
            if (id) {
              void getTabManager()?.exportToPdf(id);
            }
          },
        },
        // Deliberately no Quit item, and no `role: 'quit'` anywhere in this
        // menu — that role carries an automatic default accelerator
        // (CmdOrCtrl+Q) even when none is set explicitly, which collided
        // with "New Workspace" above once that moved onto Ctrl+Q. Quitting
        // is disabled outright (see MainWindow.ts's 'close' handler), so an
        // item that could never do anything would just be dead UI.
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'delete' },
        { role: 'selectAll' },
      ],
    },
    {
      // A note's formatting, while it's being edited (a no-op otherwise). Display only: the keys reach the note through
      // `TabManager` (the page's Ctrl+B, `handleMarkdownFormatShortcut`…), so they stay free everywhere else.
      label: 'Format',
      submenu: (
        [
          ['Bold', 'bold'],
          ['Italic', 'italic'],
          ['Highlight', 'highlight'],
          ['Inline Code', 'inlineCode'],
          ['Make a Link…', 'link'],
          null,
          ['Normal Text', 'heading0'],
          ['Heading 1', 'heading1'],
          ['Heading 2', 'heading2'],
          ['Heading 3', 'heading3'],
          ['Heading 4', 'heading4'],
          ['Heading 5', 'heading5'],
          ['Heading 6', 'heading6'],
          null,
          ['Numbered List', 'orderedList'],
          ['Bulleted List', 'bulletList'],
          ['Checklist', 'taskList'],
          null,
          ['Callout…', 'callout'],
          ['Divider', 'divider'],
          ['Code Block', 'code'],
          ['LaTeX Block', 'latex'],
          ['Table…', 'table'],
          ['Picture…', 'image'],
          ['Raw HTML', 'html'],
        ] as const
      ).map((entry): TemplateItem =>
        entry === null
          ? { type: 'separator' }
          : {
              label: entry[0],
              // Display only: the keys reach the note through `TabManager` (`handleMarkdownFormatShortcut`).
              command: entry[1],
              registerAccelerator: false,
              click: () => {
                const id = getActiveTabId();
                if (id) {
                  getTabManager()?.applyMarkdownFormat(id, entry[1]);
                }
              },
            },
      ),
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Back',
          command: 'back',
          // Display only, like Next Tab below: a text box edits with this key, so `TabManager` dispatches it
          // (standing aside while the caret is in one) instead of the menu.
          registerAccelerator: false,
          click: () => {
            const id = getActiveTabId();
            if (id) {
              getTabManager()?.goBack(id);
            }
          },
        },
        {
          label: 'Forward',
          command: 'forward',
          registerAccelerator: false,
          click: () => {
            const id = getActiveTabId();
            if (id) {
              getTabManager()?.goForward(id);
            }
          },
        },
        {
          label: 'Reload',
          command: 'reload',
          click: () => {
            const id = getActiveTabId();
            if (id) {
              getTabManager()?.reload(id);
            }
          },
        },
        {
          label: 'Toggle URL / Search',
          command: 'toggleAddressMode',
          // Display only: `TabManager.handleWindowShortcut` takes the key for a web tab (in a note it stays LaTeX).
          registerAccelerator: false,
          click: () => {
            const id = getActiveTabId();
            if (id) {
              getTabManager()?.toggleAddressMode(id);
            }
          },
        },
        {
          label: 'Toggle Search with Google',
          command: 'searchWithGoogle',
          // Display only: `TabManager.handleWindowShortcut` takes the key from the chrome and every page alike,
          // matched by physical key since Ctrl+Alt is AltGr on some layouts.
          registerAccelerator: false,
          click: () => getTabManager()?.toggleSearchWithGoogle(),
        },
        {
          label: 'Trace Site',
          command: 'traceSite',
          // Display only: `TabManager.handleWindowShortcut` takes the key from the chrome and every page alike (and
          // the trace view's own page), matched by physical key since Ctrl+Alt is AltGr on some layouts.
          registerAccelerator: false,
          click: () => {
            const id = getActiveTabId();
            if (id) {
              getTabManager()?.toggleTrace(id);
            }
          },
        },
        {
          label: 'Home',
          command: 'home',
          click: () => {
            const id = getActiveTabId();
            if (id) {
              getTabManager()?.goHome(id);
            }
          },
        },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        {
          label: 'Edit Workspace…',
          command: 'editWorkspace',
          click: () => getTabManager()?.requestEditWorkspace(),
        },
        {
          label: 'Workspace Images…',
          command: 'workspaceImages',
          click: () => getTabManager()?.requestWorkspaceImages(),
        },
        {
          label: 'Search Tabs…',
          command: 'searchTabs',
          click: () => getTabManager()?.requestTabSearch(),
        },
        {
          label: 'Ad Blocker',
          type: 'checkbox',
          checked: adBlocker.getState().enabled,
          click: (item) => adBlocker.setEnabled(item.checked),
        },
        {
          label: 'Toggle Ad Blocker for This Site',
          command: 'adBlockSite',
          // Display only: Ctrl+Alt is AltGr on many layouts, so `TabManager.handleWindowShortcut` takes the key by its
          // physical place instead.
          registerAccelerator: false,
          click: () => getTabManager()?.toggleAdBlockForActiveSite(),
        },
        {
          label: 'Find',
          command: 'find',
          click: () => getTabManager()?.openFind(),
        },
        {
          label: 'Focus Address Bar',
          command: 'focusAddressBar',
          // Display only, like Next Tab below: the note editor binds this key, so `TabManager` dispatches it
          // (standing aside while the caret is in one) instead of the menu.
          registerAccelerator: false,
          click: () => getTabManager()?.requestFocusAddressBar(),
        },
        {
          label: 'Toggle Focus Mode',
          command: 'focusMode',
          click: () => getTabManager()?.toggleFocusMode(),
        },
        {
          label: 'Toggle Side Panel',
          command: 'sidePanel',
          click: () => getTabManager()?.toggleSidePanel(),
        },
        {
          label: 'Edit PDF Sections',
          command: 'editPdfSections',
          click: () => getTabManager()?.toggleSectionEditing(),
        },
        // The tools' entries below are display only: `TabManager.handleToolShortcut` dispatches their keys from the
        // chrome, so that a page with the keyboard gets them (a web app's own Ctrl+I, P, E…) — a registered
        // accelerator would take its key before any page saw it.
        {
          label: 'Pan Tool',
          command: 'panTool',
          registerAccelerator: false,
          click: () => getTabManager()?.setActivePointerMode('pan'),
        },
        {
          label: 'Select Tool',
          command: 'selectTool',
          registerAccelerator: false,
          click: () => getTabManager()?.setActivePointerMode('select'),
        },
        {
          label: 'Toggle Laser Pointer',
          command: 'laserPointer',
          registerAccelerator: false,
          click: () => getTabManager()?.toggleLaserPointer(),
        },
        {
          label: 'Toggle Pen',
          command: 'pen',
          registerAccelerator: false,
          click: () => getTabManager()?.togglePen(),
        },
        {
          label: 'Toggle Highlighter',
          command: 'highlighter',
          registerAccelerator: false,
          click: () => getTabManager()?.toggleHighlighter(),
        },
        {
          label: 'Toggle Comments',
          command: 'comments',
          registerAccelerator: false,
          click: () => getTabManager()?.toggleCommentTool(),
        },
        {
          label: 'Toggle Text Box',
          command: 'textBox',
          registerAccelerator: false,
          click: () => getTabManager()?.toggleTextTool(),
        },
        {
          label: 'Toggle Crop',
          command: 'crop',
          registerAccelerator: false,
          click: () => getTabManager()?.toggleCrop(),
        },
        {
          label: 'Toggle Element Selector',
          command: 'elementSelector',
          registerAccelerator: false,
          click: () => getTabManager()?.toggleElementSelector(),
        },
        {
          label: 'Revert Annotations',
          command: 'revertAnnotations',
          registerAccelerator: false,
          // Confirmed first, as the Tools sidebar's Revert is: the chrome asks for "REVERT" to be typed.
          click: () => getTabManager()?.requestRevert(),
        },
        {
          label: 'Toggle Theme',
          command: 'toggleTheme',
          click: () => getTabManager()?.requestToggleTheme(),
        },
        {
          // The two selected tabs side by side, or back to one; the key itself is handled in `handleWindowShortcut`.
          label: 'Split Screen',
          command: 'splitScreen',
          registerAccelerator: false,
          click: () => getTabManager()?.toggleSplitScreen(),
        },
        { type: 'separator' },
        {
          label: 'Toggle Sidebar',
          command: 'toggleSidebar',
          // Display only: a focused tab's page keeps Ctrl+L, so `TabManager` takes it (`handleAppNavigationKey`), and
          // only while the tab is unfocused or being edited.
          registerAccelerator: false,
          click: () => getTabManager()?.toggleSidebar(),
        },
        { type: 'separator' },
        {
          label: 'Next Tab',
          command: 'nextTab',
          // Display only: Ctrl+Left/Right also jumps a word in a text box, so `TabManager`'s own key handling
          // (which can tell when the caret is in one) does the switching instead of the menu.
          registerAccelerator: false,
          click: () => getTabManager()?.cycleTab(1),
        },
        {
          label: 'Previous Tab',
          command: 'previousTab',
          registerAccelerator: false,
          click: () => getTabManager()?.cycleTab(-1),
        },
        {
          label: 'Next Workspace',
          command: 'nextWorkspace',
          // Display only, like Next Tab below: a text box edits with this key, so `TabManager` dispatches it
          // (standing aside while the caret is in one) instead of the menu.
          registerAccelerator: false,
          click: () => getTabManager()?.cycleWorkspace(1),
        },
        {
          label: 'Previous Workspace',
          command: 'previousWorkspace',
          registerAccelerator: false,
          click: () => getTabManager()?.cycleWorkspace(-1),
        },
        { type: 'separator' },
        {
          // Deliberately not `role: 'resetZoom'`/`'zoomIn'`/`'zoomOut'` —
          // those built-in roles zoom `browserWindow.webContents`, the
          // chrome's own top-level page (sidebar, tab strip, toolbar and
          // all), not the active tab's content. `TabManager.zoomIn` etc.
          // zoom that tab's own `WebContentsView` instead, leaving the
          // chrome at native size.
          label: 'Actual Size',
          command: 'actualSize',
          click: () => getTabManager()?.resetZoom(),
        },
        {
          label: 'Zoom In',
          // Plain '=' rather than 'Plus' — 'Plus' matches only the
          // Shift-held report of the key on most layouts, which is why
          // this used to require Ctrl+Shift+= instead of just Ctrl+=.
          command: 'zoomIn',
          click: () => getTabManager()?.zoomIn(),
        },
        {
          label: 'Zoom Out',
          command: 'zoomOut',
          click: () => getTabManager()?.zoomOut(),
        },
        {
          label: 'Focus Zoom',
          command: 'focusZoom',
          click: () => getTabManager()?.requestFocusZoom(),
        },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      // The three window-control buttons' own commands (see `WindowControls`), so
      // each has a keyboard command as well as its button.
      // Not `role: 'windowMenu'` — its non-macOS default submenu appends a
      // built-in "Close" item (role: 'close') that calls `window.close()`
      // directly. Confirmed via real keyboard/mouse input: with focus on
      // chrome UI outside any tab's own webContents (e.g. clicking a
      // workspace pill in the sidebar), that item's native accelerator
      // wins over "Close Tab" above and quits the whole app instead of
      // just closing a tab. Tab content itself was never affected, since
      // TabManager's `before-input-event` handler on each tab's webContents
      // consumes Ctrl+W first. So the items here are explicit, with their own
      // accelerators, and "Close Window" is only reachable by Alt+F4, which
      // Windows already handles for the window itself (`registerAccelerator:
      // false` just shows the hint here and doesn't register a second handler).
      label: 'Window',
      submenu: [
        {
          label: 'Minimize',
          command: 'minimize',
          click: () => BrowserWindow.getFocusedWindow()?.minimize(),
        },
        {
          label: 'Maximize / Restore',
          command: 'maximize',
          click: () => {
            const window = BrowserWindow.getFocusedWindow();
            if (window?.isMaximized()) {
              window.unmaximize();
            } else {
              window?.maximize();
            }
          },
        },
        {
          // Covers every window with the password screen. The menu goes while they're covered, so this can't fire
          // again behind it.
          label: 'Lock',
          command: 'lock',
          click: () => onLock(),
        },
        {
          label: 'Close Window',
          command: 'closeWindow',
          registerAccelerator: false,
          click: () => BrowserWindow.getFocusedWindow()?.close(),
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(withKeys(template, keysFor)));
}
