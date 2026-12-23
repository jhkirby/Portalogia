// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

import type { AddressMode, SearchEngine, SearchQuota } from './search';

/** A page loaded in a `WebContentsView`, same as every tab before terminal tabs existed. */
/** A load's bytes: received so far, over the bytes it's known to be loading (see `BrowserTabState.loadBytes`). */
export interface LoadBytes {
  readonly loaded: number;
  readonly total: number;
}

export interface BrowserTabState {
  readonly kind: 'browser';
  readonly id: string;
  readonly title: string;
  readonly url: string;
  readonly isLoading: boolean;
  /**
   * How far the page's load has got, 0-100 (an estimate: see `loadProgress.ts`), for the address bar's progress
   * line. 100 for a second after it finishes, then `null` until the next load.
   */
  readonly loadProgress: number | null;
  /**
   * The page's load in bytes, beside its percentage in the address bar: received so far, over the bytes of every
   * response it's known to be loading. A page finds what it loads as it goes, so the total grows with it; at the end
   * it's what the page loaded. `null` whenever `loadProgress` is.
   */
  readonly loadBytes: LoadBytes | null;
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
  readonly favicon: string | null;
  /** What a drag on the page does — see `PointerMode`. `'select'` (the page's own behavior) by default. */
  readonly pointerMode: PointerMode;
  /**
   * Whether the address bar's Trace button shows: an `http:`/`https:` page whose last document load succeeded (not
   * the home page, a new tab, `file://` or the error page). Kept while a new load runs, so it follows Reload.
   */
  readonly canTrace: boolean;
  /** Whether the trace view is laid over this tab's page (`TraceOverlay`). */
  readonly isTraceOpen: boolean;
  /**
   * What the address bar takes typed text as, for this tab: only addresses (`'url'`, every new tab and every launch),
   * or searches too (`'search'`, until switched back with the bar's toggle or Ctrl+Shift+L).
   */
  readonly addressMode: AddressMode;
  /**
   * Whether the secrets saved for a page's site are filled into it in this tab (the toolbar's autofill button, beside
   * the ad blocker's). On for every new tab; turned off, this tab's pages are never sent a secret.
   */
  readonly autofill: boolean;
  /**
   * For a page opened from the computer (`LOCAL_PAGE_SCHEME`): whether it may reach the internet (SEC-003). Off for
   * each page opened, so a page that read its own folder can't send it anywhere; the toolbar's network button turns
   * it on for the tab. Means nothing for any other page.
   */
  readonly localNetwork: boolean;
  /** The workspace this tab belongs to; only its own workspace's tab row shows it. */
  readonly workspaceId: string;
}

/**
 * A shell session backed by a `node-pty` process in the main process and
 * rendered with `xterm.js` in its own `WebContentsView` (`terminal.html`),
 * same as a browser tab's page — see `TerminalManager` and
 * `TabManager.createTerminalTab`. No URL, favicon, or navigation state
 * applies.
 */
export interface TerminalTabState {
  readonly kind: 'terminal';
  readonly id: string;
  readonly title: string;
  /** Whether the underlying shell process has exited (e.g. the user typed `exit`). */
  readonly exited: boolean;
  /** What a drag on the terminal does: `'select'` selects its text (the default), `'pan'` moves its scrollback. */
  readonly pointerMode: PointerMode;
  readonly workspaceId: string;
}

/**
 * A PDF viewer/editor, rendered with pdf.js in its own `WebContentsView`
 * (`pdf.html`) — see `TabManager.createPdfTab`. No URL, favicon, or
 * navigation state applies; `title` is the open file's name, or "PDF"
 * before one is opened.
 */
export interface PdfTabState {
  readonly kind: 'pdf';
  readonly id: string;
  readonly title: string;
  /** The open file's name, or `null` before one is opened. Always editable in the chrome toolbar. */
  readonly fileName: string | null;
  /** The open file's full path on disk, or `null` before one is opened — what a PDF bookmark saves. */
  readonly filePath: string | null;
  /** The 1-based page in view; meaningless while `pageCount` is 0. */
  readonly page: number;
  /** Pages in the open document, 0 before one is opened. */
  readonly pageCount: number;
  /**
   * How far the file being opened has got, 0-100 — read from disk, then its pages measured — for the file bar's
   * progress, or `null` when there's none to show (see `FileLoadProgress`).
   */
  readonly loadProgress: number | null;
  /** The file's load in bytes, read from disk over its size, beside the percentage; `null` whenever `loadProgress` is. */
  readonly loadBytes: LoadBytes | null;
  /** Whether a jump in the document (a followed link, the page box) has left an earlier place to step back to. */
  readonly canGoBack: boolean;
  /** Whether stepping back has left a later place to step forward to. */
  readonly canGoForward: boolean;
  /** What a drag on the document does: `'pan'` moves it (the default), `'select'` selects its text and lets its links be clicked. */
  readonly pointerMode: PointerMode;
  readonly workspaceId: string;
}

/**
 * What a drag on a PDF, a note, a web page or a terminal does: `'pan'` moves
 * it like a hand on paper (and a click does nothing), `'select'` selects its
 * text and lets its links take clicks.
 */
export type PointerMode = 'pan' | 'select';

/**
 * How the user holds the active tab's page (a web page, PDF, note or terminal):
 * - `'unfocused'`: the page is a still picture that takes no input. The app's keys (tabs, workspaces, the
 *   sidebars, the number keys) and the Tools sidebar's Page section work. A tab selected again starts here.
 * - `'focused'`: the page is used as itself, with Pan, Select and its own keys; the annotation tools and the laser
 *   pointer are off. A newly opened tab starts here.
 * - `'editing'`: as focused, with the annotation tools and the laser pointer too, and the app's keys; its frame shows
 *   white.
 * Unfocused: Escape → focused, Shift+Escape → editing. Focused or editing: Shift+Escape → unfocused.
 * A tab with nothing loaded (the home page, a note or PDF tab with no file) has no states: its page is simply used,
 * the keyboard going in with a click on it and out with a click on the chrome (or Shift+Escape), as History's does.
 * Once something loads in it, it's focused.
 */
export type ContentState = 'unfocused' | 'focused' | 'editing';

/**
 * The browsing history: a table of the pages reached, rendered in its own
 * `WebContentsView` (`history.html`) — see `TabManager.createHistoryTab` and
 * `HistoryController`. No URL, favicon, or navigation state applies.
 */
export interface HistoryTabState {
  readonly kind: 'history';
  readonly id: string;
  readonly title: string;
  readonly workspaceId: string;
}

/**
 * The saved bookmarks: a table of every page, PDF and note bookmarked,
 * rendered in its own `WebContentsView` (`bookmarks.html`) — see
 * `TabManager.createBookmarksTab` and `BookmarksController`. Like a History
 * tab, no URL, favicon, or navigation state applies.
 */
export interface BookmarksTabState {
  readonly kind: 'bookmarks';
  readonly id: string;
  readonly title: string;
  /** Whether the table can be changed: `'view'` only lists (and opens) them, `'edit'` renames, re-points and deletes. */
  readonly mode: 'view' | 'edit';
  readonly workspaceId: string;
}

/**
 * The saved secrets: a table of every username and password kept for filling
 * in on websites, rendered in its own `WebContentsView` (`secrets.html`) — see
 * `TabManager.createSecretsTab` and `SecretsController`. Like a Bookmarks tab,
 * it's viewed or edited, and no URL, favicon, or navigation state applies.
 */
export interface SecretsTabState {
  readonly kind: 'secrets';
  readonly id: string;
  readonly title: string;
  /** Whether the table can be changed: `'view'` only lists (and copies) them, `'edit'` renames, re-points, changes and deletes. */
  readonly mode: 'view' | 'edit';
  readonly workspaceId: string;
}

/**
 * A Markdown note, viewed rendered or edited as source in its own
 * `WebContentsView` (`markdown.html`) — see `TabManager.createMarkdownTab`
 * and `MarkdownController`. No URL or favicon applies; `title` is the open
 * file's name, or "Markdown" before one is opened.
 */
export interface MarkdownTabState {
  readonly kind: 'markdown';
  readonly id: string;
  readonly title: string;
  /** The open file's name (with its extension), or `null` before one is opened. Always editable in the chrome toolbar. */
  readonly fileName: string | null;
  /** The open file's full path on disk, or `null` before one is opened — what a Markdown bookmark saves. */
  readonly filePath: string | null;
  /** Whether the note can be changed: `'view'` is read-only, `'edit'` is editable. */
  readonly mode: 'view' | 'edit';
  /**
   * How the note is shown: `'formatted'` draws it (headings, emphasis, links),
   * `'raw'` shows its exact characters. Independent of `mode`: editing while
   * formatted edits the drawn note in place.
   */
  readonly display: MarkdownDisplay;
  /**
   * How wide the formatted note is drawn, as a percent of the page's width — the toolbar's width slider. Never less
   * than `contentWidthMin` (0 means as narrow as that); the raw text keeps a text file's own width.
   */
  readonly contentWidth: number;
  /** The percent of the page's width the note's usual column takes — the slider's least — as the page measures it. */
  readonly contentWidthMin: number;
  /** How far the note being opened has got, 0-100, or `null` when there's none to show — see `PdfTabState.loadProgress`. */
  readonly loadProgress: number | null;
  /** The file's load in bytes, read from disk over its size, beside the percentage; `null` whenever `loadProgress` is. */
  readonly loadBytes: LoadBytes | null;
  /** Whether following a link has left an earlier note this tab can step back to. */
  readonly canGoBack: boolean;
  /** Whether stepping back has left a later note this tab can step forward to. */
  readonly canGoForward: boolean;
  /** What a drag on the note does — see `PointerMode`. `'select'` by default. */
  readonly pointerMode: PointerMode;
  readonly workspaceId: string;
}

/** A Markdown tab's display — see `MarkdownTabState.display`. */
export type MarkdownDisplay = 'formatted' | 'raw';

/** Everything the chrome UI needs to render one tab: browser, terminal, PDF, Markdown, history, bookmarks or secrets. */
export type TabState =
  | BrowserTabState
  | TerminalTabState
  | PdfTabState
  | MarkdownTabState
  | HistoryTabState
  | BookmarksTabState
  | SecretsTabState;

/** A named, colored group that a tab belongs to (see `WorkspaceBar`). */
export interface WorkspaceState {
  readonly id: string;
  readonly name: string;
  /** The color of the workspace's icon in the sidebar, as `#rrggbb`. */
  readonly color: string;
  /** Which `WorkspaceIconId` the sidebar draws for it. */
  readonly icon: string;
}

/**
 * A saved page, or a saved PDF or Markdown file on disk, persisted across
 * restarts by the main process. A file bookmark's `url` is the file's
 * `file://` URL (never navigable — a bookmark is only ever navigated to when
 * `kind` is `'page'`) and `path` is the file's location, which is what it's
 * matched and reopened by.
 */
export interface BookmarkState {
  readonly id: string;
  readonly title: string;
  readonly url: string;
  readonly kind: 'page' | 'pdf' | 'markdown';
  /** The file's path on disk; `null` for a page. */
  readonly path: string | null;
}

/**
 * A saved workspace image, as the chrome lists it: a workspace's name, color
 * and icon, and how many tabs it would open — the tabs themselves stay in
 * main (see `WorkspaceImageStore`). Opening one makes a new workspace with
 * those tabs, in order.
 */
export interface WorkspaceImageState {
  readonly id: string;
  readonly name: string;
  /** The workspace's icon color, as `#rrggbb`. */
  readonly color: string;
  /** Which `WorkspaceIconId` it draws. */
  readonly icon: string;
  /** How many tabs opening it creates. */
  readonly tabCount: number;
}

/** The pair of tabs shown side by side when split view is active. */
export interface SplitViewState {
  readonly primaryTabId: string;
  readonly secondaryTabId: string;
}

/** The full set of tabs plus which one is on screen. */
export interface BrowserState {
  readonly tabs: readonly TabState[];
  readonly activeTabId: string | null;
  readonly workspaces: readonly WorkspaceState[];
  readonly activeWorkspaceId: string;
  /**
   * The workspaces other windows show, in no order. Each window shows a workspace of its own, so this window can't
   * switch to one of these, and "Open new window" is hidden once every workspace is here or this window's.
   */
  readonly takenWorkspaceIds: readonly string[];
  readonly bookmarks: readonly BookmarkState[];
  /** The saved workspace images, in the order they were saved. */
  readonly workspaceImages: readonly WorkspaceImageState[];
  /**
   * For each workspace whose tabs are exactly those of a saved image (same
   * kinds, addresses and files, in the same order), that image's id — what
   * fills the sidebar's star. Adding, changing or reordering a tab takes a
   * workspace out of it, so it can be saved as a different image.
   */
  readonly savedWorkspaceImages: Readonly<Record<string, string>>;
  readonly splitView: SplitViewState | null;
  /**
   * The active workspace's split pair: the two tabs last shown side by side there, left then right — whether they're on
   * screen now (`splitView`) or put away while another tab is shown, until either is chosen again. The tab row draws
   * them next to each other as one joint tab. `null` when the workspace has none.
   */
  readonly splitPair: SplitViewState | null;
  readonly focusMode: boolean;
  /**
   * Whether the active tab's own page has the keyboard (rather than the chrome): the frame around a web page lights up
   * in the accent while it does. Clicking into the page gives it the keyboard; Shift+Escape takes it back to the
   * chrome, and Escape in the chrome hands it to the page again.
   */
  readonly contentFocused: boolean;
  /** How the active tab's page is held — see `ContentState`. `'focused'` for a tab with no states (History…). */
  readonly contentState: ContentState;
  /**
   * Whether the active tab has the content states (`ContentState`): a web page, PDF, note or terminal with something
   * loaded. Without them its stat bar shows no state, and `contentState` is `'focused'`.
   */
  readonly contentHasStates: boolean;
  /** Whether the workspace sidebar is currently shown (toggled via Ctrl+L). */
  readonly sidebarVisible: boolean;
  /** Whether the Tools sidebar on the right is shown in full, rather than as a rail of its tools' icons. */
  readonly toolsSidebarVisible: boolean;
  /** Whether the active tab has any marks — highlights, comments, text boxes, drawings, crops — for Revert to take off. */
  readonly canRevert: boolean;
  /** The tab currently grabbed for keyboard reordering (Ctrl+Space held, then Left/Right to nudge it) — `null` when nothing is grabbed. */
  readonly grabbedTabId: string | null;
  /**
   * The tabs multi-selected with Ctrl/Shift+click, active tab included — empty
   * unless two or more are selected. Joint operations (drag out, drag into a
   * workspace, Ctrl+W) act on all of them. Window-local, like `activeTabId`.
   */
  readonly selectedTabIds: readonly string[];
  /**
   * The same multi-selected tabs in the order they were selected — the active one first, then each as it was
   * Ctrl+clicked (a Shift+click range from the active one outward) — empty unless two or more are. Split screen puts
   * the first on the left and the second on the right.
   */
  readonly tabSelectionOrder: readonly string[];
  /** The tab whose page has the keyboard — the active one, or in split screen whichever side has it — or `null`. */
  readonly focusedTabId: string | null;
  /** Where Search mode's text goes: the results page, or Google (the toolbar's Google button). */
  readonly searchEngine: SearchEngine;
  /**
   * The month's search allowance. While `exhausted`, the address bar's URL/Search toggle is off and typed text goes to
   * Google, until `resetsAt`.
   */
  readonly searchQuota: SearchQuota;
  /** The workspaces multi-selected with Ctrl/Shift+click, active one included — empty unless two or more are selected. Ctrl+Alt+W removes them all. */
  readonly selectedWorkspaceIds: readonly string[];
  /** The active tab's own zoom, as a whole percent (25–200, 100 = native size) — never the chrome's, which is never zoomed. */
  readonly zoomPercent: number;
  /** In split screen, the right side's own zoom, as `zoomPercent` is the left's (the active tab's). */
  readonly splitZoomPercent: number;
  /** Whether the laser pointer overlay is currently on (Ctrl+I, or the toolbar button) — see `LaserPointerOverlay`. */
  readonly laserPointerActive: boolean;
  /** Whether the highlighter tool is currently on (Ctrl+J, or the toolbar button) — see `HighlighterController`. */
  readonly highlighterActive: boolean;
  /** Whether the comment tool is currently on (Ctrl+M, or the toolbar button) — see `CommentController`. */
  readonly commentToolActive: boolean;
  /** Whether this window's find bar (Ctrl+F) is open — see `FindOverlay`. */
  readonly findOpen: boolean;
  /** Whether the text box tool is currently on (Ctrl+E, or the toolbar button) — see `TextBoxController`. */
  readonly textToolActive: boolean;
  /** Whether the pen tool is currently on (Ctrl+P, or the toolbar button) — see `PenController`. */
  readonly penActive: boolean;
  /** Whether the PDF crop tool is currently on (Ctrl+Shift+X, or the toolbar button). */
  readonly cropActive: boolean;
  /** Whether the Element Selector is on (Ctrl+Shift+Y, or the toolbar button) — see `ElementSelectorController`. */
  readonly elementSelectorActive: boolean;
}
