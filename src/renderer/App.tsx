// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { HistoryClearRange, MarkdownFormatAction, PageStats, SecretDeleteRequest } from '@shared/ipc-contract';
import { HOME_URL } from '@shared/constants';
import type { TabState } from '@shared/tab-state';
import { isLocalPageUrl } from '@shared/url';
import { AddressBar } from './components/AddressBar';
import { BookmarkPopup } from './components/BookmarkPopup';
import { ClearHistoryPopup } from './components/ClearHistoryPopup';
import { ConfirmWordPopup } from './components/ConfirmWordPopup';
import { Mist } from './components/Mist';
import { ToolsBar, type ToolsBarAction, type ToolsBarSection } from './components/ToolsBar';
import {
  BoldIcon,
  CodeBlockIcon,
  ExportIcon,
  EyeIcon,
  FileCloseIcon,
  FileNewIcon,
  FileOpenIcon,
  HomeIcon,
  TraceIcon,
  FormattedIcon,
  ItalicIcon,
  LatexIcon,
  LinkIcon,
  NoteEditIcon,
  RawIcon,
  TableIcon,
  HeadingIcon,
  BulletListIcon,
  NumberedListIcon,
  ChecklistIcon,
  CalloutIcon,
  DividerIcon,
  ImageIcon,
  HtmlIcon,
  TrashIcon,
} from './components/icons';
import { setKeyOverrides, shortcutOf } from './lib/shortcuts';
import { ContentSnapshot } from './components/ContentSnapshot';
import { UnfocusCover } from './components/UnfocusCover';
import { NavControls } from './components/NavControls';
import { PageActions, TabActions } from './components/PageActions';
import { HistoryToolbar } from './components/HistoryToolbar';
import { BookmarksToolbar } from './components/BookmarksToolbar';
import { SecretsToolbar } from './components/SecretsToolbar';
import { MarkdownToolbar } from './components/MarkdownToolbar';
import { MetalBackground } from './components/MetalBackground';
import { PdfToolbar } from './components/PdfToolbar';
import { PopupTransition } from './components/PopupTransition';
import { TabBar } from './components/TabBar';
import { TitlebarClock } from './components/TitlebarClock';
import { TabSearchPopup } from './components/TabSearchPopup';
import { WorkspaceEditPopup } from './components/WorkspaceEditPopup';
import { WindowControls } from './components/WindowControls';
import { WorkspaceBar } from './components/WorkspaceBar';
import { ItemsStatusBar, WebStatusBar } from './components/WebStatusBar';
import { WorkspaceImagesPopup } from './components/WorkspaceImagesPopup';
import { MoveTabPopup, type MoveTabDestination } from './components/MoveTabPopup';
import { SettingsPopup } from './components/SettingsPopup';
import { hostOfUrl, useAdBlock } from './hooks/useAdBlock';
import { useTabs } from './hooks/useTabs';
import { useTheme } from './hooks/useTheme';
import { useThemeColors } from './hooks/useThemeColors';
import { useSettings } from './hooks/useSettings';
import { usePointerGlow } from './hooks/usePointerGlow';
import { isSettingsOpen } from './lib/settingsOpen';

/** The popups that cover the page, each closed with an animation (see `PopupTransition`). */
type PopupName = 'bookmark' | 'tabSearch' | 'focusSearch' | 'images' | 'workspaceEdit' | 'clearHistory' | 'deleteNote' | 'revert' | 'deleteSecret' | 'moveTab' | 'settings';

/** The longest a popup's closing motion may take before it closes anyway (it can't end while the window is hidden). */
const POPUP_EXIT_FALLBACK_MS = 500;

/** How long after the address bar is asked to take the caret one drawn anew still takes it: a new tab's, which replaces the one asked. */
const ADDRESS_FOCUS_HANDOVER_MS = 300;

/**
 * A file's name without its extension (`iot.md` → `iot`), the name a PDF or note bookmark starts with. A name that
 * is only an extension (`.md`) is left whole, so the box never starts empty.
 * @param fileName The file's name.
 */
function withoutExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}

/** `BookmarkPopup`'s state while open — captured once, when the star button is clicked, not re-derived live, since the popup edits its own copy of the name/URL independent of whatever the tab does in the meantime. */
interface BookmarkPopupState {
  readonly tabId: string;
  /** What the popup saves: a page by its URL, or the tab's open PDF by its file path. */
  readonly variant: 'page' | 'pdf' | 'markdown';
  readonly url: string;
  readonly title: string;
  readonly previewImage: string | null;
}

/**
 * The browser chrome: a full-width top bar (tab strip, back/forward/
 * reload, address bar, and the overlays/toggles layered on top of it —
 * tab search, split view, Focus Mode), with the workspace sidebar beneath
 * it on the left rather than competing with it for the top-left corner,
 * and the tab content area filling what's left. No tab's actual content is
 * rendered here at all, browser or terminal — it's one or two native
 * `WebContentsView`s the main process positions directly over that same
 * area (see `TabManager`). `BookmarkPopup` is the one thing that does live
 * in that area's own DOM node (`.tab-content`) — see its render below for
 * why.
 */
export function App() {
  const {
    activeTab,
    activeTabId,
    workspaces,
    activeWorkspaceId,
    takenWorkspaceIds,
    workspaceTabs,
    tabs,
    bookmarks,
    workspaceImages,
    savedWorkspaceImages,
    splitView,
    splitPair,
    tabSelectionOrder,
    focusedTabId,
    toggleSplitScreen,
    swapSplitSides,
    focusMode,
    contentFocused,
    contentState,
    contentHasStates,
    sidebarVisible,
    toolsSidebarVisible,
    toggleToolsSidebar,
    canRevert,
    grabbedTabId,
    closeTab,
    duplicateTab,
    activateTab,
    selectedTabIds,
    selectedWorkspaceIds,
    toggleTabSelection,
    selectTabRange,
    toggleWorkspaceSelection,
    selectWorkspaceRange,
    moveTab,
    moveTabToWorkspace,
    navigate,
    goBack,
    goForward,
    reload,
    toggleTrace,
    toggleAddressMode,
    setSearchEngine,
    searchEngine,
    searchQuota,
    stop,
    openPdfFile,
    setPointerMode,
    renamePdfFile,
    openMarkdownFile,
    openLocalPage,
    newMarkdownFile,
    closeMarkdownFile,
    renameMarkdownFile,
    setMarkdownMode,
    setMarkdownDisplay,
    navigateMarkdownHistory,
    formatMarkdown,
    addMarkdownBookmark,
    openMarkdownPath,
    openMarkdownBookmark,
    revertPage,
    deleteSecret,
    createWorkspace,
    switchWorkspace,
    renameWorkspace,
    moveWorkspace,
    updateWorkspace,
    removeWorkspace,
    saveWorkspaceImage,
    openWorkspaceImage,
    removeWorkspaceImage,
    renameWorkspaceImage,
    openNewWindow,
    addBookmark,
    removeBookmark,
    toggleBookmark,
    addPdfBookmark,
    openPdfBookmark,
    openPdfPath,
    beginTabPreview,
    endTabPreview,
    toggleSidebar,
    setFocusMode,
    zoomPercent,
    zoomIn,
    zoomOut,
    setZoom,
    laserPointerActive,
    setLaserPointer,
    highlighterActive,
    setHighlighter,
    commentToolActive,
    setCommentTool,
    textToolActive,
    setTextTool,
    findOpen,
    setFind,
    penActive,
    setPen,
    cropActive,
    setCrop,
    elementSelectorActive,
    setElementSelector,
    exportPdfFile,
    closePdfFile,
  } = useTabs();

  /** The tab-search popup's state while open: the active tab's last frame, shown blurred behind it. */
  const [tabSearch, setTabSearch] = useState<{ readonly tabId: string | null; readonly previewImage: string | null } | null>(null);
  const [bookmarkPopup, setBookmarkPopup] = useState<BookmarkPopupState | null>(null);
  /**
   * Whether the pointer is on the tab row, as main reports it (`watchTitlebarHover`): the row's empty space is the
   * window's drag region, where the page never sees the pointer, so `:hover` alone can't show the controls there.
   */
  const [pointerOnTitlebar, setPointerOnTitlebar] = useState(false);
  useEffect(() => window.portalogia.onTitlebarPointer(setPointerOnTitlebar), []);
  /** The shown tab whose page the pointer is over (main watches it), for the hover glow on a web page's frame. */

  // While a tab is grabbed for keyboard reordering (Ctrl+Space, then the arrows), the gesture's keys come here and are
  // swallowed: main lets them through rather than preventing them, since a key-down it prevents makes Chromium drop the
  // keyUps after it, and the release of Ctrl+Space would never be seen (`TabManager.handleReorderGestureInput`).
  useEffect(() => {
    if (grabbedTabId === null) {
      return undefined;
    }
    const swallow = (event: KeyboardEvent): void => {
      if (event.key === ' ' || event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('keydown', swallow, true);
    return () => window.removeEventListener('keydown', swallow, true);
  }, [grabbedTabId]);
  const titlebarRef = useRef<HTMLDivElement>(null);
  usePointerGlow(titlebarRef, true);
  /** The latest stats main sent for the active web page, with the tab they're for (`WebStatusBar`). */
  const [pageStats, setPageStats] = useState<{
    readonly tabId: string;
    readonly stats: PageStats | null;
    readonly items: readonly string[] | null;
  } | null>(null);
  useEffect(() => window.portalogia.onPageStats((tabId, stats, items) => setPageStats({ tabId, stats, items })), []);
  /** Popups playing their closing motion; each one's real close waits in `popupFinishers` until it ends. */
  const [closingPopups, setClosingPopups] = useState<ReadonlySet<PopupName>>(() => new Set());
  const popupFinishers = useRef(new Map<PopupName, () => void>());

  /** Really closes a popup whose closing motion has ended (or run out of time). Safe to call twice. */
  const finishPopupClose = (name: PopupName): void => {
    const finish = popupFinishers.current.get(name);
    if (!finish) {
      return;
    }
    popupFinishers.current.delete(name);
    setClosingPopups((current) => {
      const next = new Set(current);
      next.delete(name);
      return next;
    });
    finish();
  };

  /**
   * Closes a popup with its closing motion first: the page's still sharpens as the panel shrinks, and only then does
   * `finish` take it away and give the tab its live view back — which, coming back sooner, would cover the motion.
   * What the close leads to (another tab, a new workspace) waits for `finish` too, for the same reason.
   * @param name The popup.
   * @param finish What really closing it takes.
   */
  const closePopupAnimated = (name: PopupName, finish: () => void): void => {
    if (popupFinishers.current.has(name)) {
      return;
    }
    popupFinishers.current.set(name, finish);
    setClosingPopups((current) => new Set([...current, name]));
    window.setTimeout(() => finishPopupClose(name), POPUP_EXIT_FALLBACK_MS);
  };
  /**
   * The centered address bar while open (Ctrl+/ in Focus Mode, where the toolbar's is out of sight): the tab it
   * navigates, and the still of it standing in, blurred, behind the bar.
   */
  const [focusSearch, setFocusSearch] = useState<{ readonly tabId: string; readonly previewImage: string | null } | null>(
    null,
  );
  /** The move-tab popup while open: the tab being moved, and the still of it standing in behind the popup. */
  const [movePopup, setMovePopup] = useState<{ readonly tabId: string; readonly previewImage: string | null } | null>(null);
  const [imagesPopup, setImagesPopup] = useState<{ readonly tabId: string | null; readonly previewImage: string | null } | null>(null);
  /** The settings popup while open, and the still of the tab standing in behind it (none with no tab open). */
  const [settingsPopup, setSettingsPopup] = useState<{ readonly tabId: string | null; readonly previewImage: string | null } | null>(null);
  /** The workspace editor while open: which workspace, and the still of the tab standing in behind it. */
  const [workspaceEdit, setWorkspaceEdit] = useState<{ readonly workspaceId: string; readonly tabId: string | null; readonly previewImage: string | null } | null>(null);
  const { theme, toggleTheme } = useTheme();
  useThemeColors();
  const { settings } = useSettings();
  // Settings → Keybindings: every tooltip's keys, taken before the components below render them.
  setKeyOverrides(settings.keybindings.overrides);
  // Settings → Layout: the most tabs a workspace holds. Main enforces it; the chrome only greys out what it refuses.
  const maxTabs = settings.layout.maxTabsPerWorkspace;
  const adBlock = useAdBlock();

  // Belt-and-suspenders for the chrome-focused case, same reasoning as
  // Ctrl+Shift+F's menu accelerator: reliable when chrome itself has OS
  // focus, which is the case this covers (TabManager's own
  // `before-input-event` handler covers the tab-focused case, the far more
  // likely one while Focus Mode is fullscreen or the laser pointer/
  // highlighter is on, both of which are meant to be used over a tab's own
  // content — see there). Gated on all three so it can never interfere with
  // Escape's other, unrelated uses elsewhere in the chrome (AddressBar,
  // WorkspaceBar's rename, the tab search popup) when none of them are active.
  // Escape in the chrome with nothing there using it — no tool or Focus Mode to leave (the effect below), no text box
  // (whose Escape only leaves it), no popup (whose own handler takes the key) — hands the keyboard to the active tab's
  // page, the other half of the page's Shift+Escape.
  useEffect(() => {
    if (
      focusMode ||
      laserPointerActive ||
      highlighterActive ||
      commentToolActive ||
      textToolActive ||
      penActive ||
      cropActive ||
      elementSelectorActive
    ) {
      return undefined;
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLInputElement && target.type !== 'checkbox' && target.type !== 'radio') ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }
      void window.portalogia.focusContent();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    focusMode,
    laserPointerActive,
    highlighterActive,
    commentToolActive,
    textToolActive,
    penActive,
    cropActive,
    elementSelectorActive,
  ]);

  useEffect(() => {
    if (
      !focusMode &&
      !laserPointerActive &&
      !highlighterActive &&
      !commentToolActive &&
      !textToolActive &&
      !penActive &&
      !cropActive &&
      !elementSelectorActive
    ) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') {
        return;
      }
      // Escape in a text box only takes the caret out of it (the preload does that); the next one reaches here.
      const target = event.target;
      if (
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLInputElement && target.type !== 'checkbox' && target.type !== 'radio') ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }
      if (focusMode) {
        setFocusMode(false);
      }
      if (laserPointerActive) {
        setLaserPointer(false);
      }
      if (highlighterActive) {
        setHighlighter(false);
      }
      if (commentToolActive) {
        setCommentTool(false);
      }
      if (textToolActive) {
        setTextTool(false);
      }
      if (penActive) {
        setPen(false);
      }
      if (cropActive) {
        setCrop(false);
      }
      if (elementSelectorActive) {
        setElementSelector(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    focusMode,
    setFocusMode,
    laserPointerActive,
    setLaserPointer,
    highlighterActive,
    setHighlighter,
    commentToolActive,
    setCommentTool,
    textToolActive,
    setTextTool,
    penActive,
    setPen,
    cropActive,
    setCrop,
    elementSelectorActive,
    setElementSelector,
  ]);

  const browserTab = activeTab?.kind === 'browser' ? activeTab : null;
  // Find searches a page, a terminal's buffer, or a PDF or note that has a file open — not a History, Bookmarks or Secrets tab (each has its own search) or an empty PDF or note.
  // A web tab with no site loaded (its home page) has nothing to search either.
  const canFind =
    (activeTab?.kind === 'browser' && activeTab.url !== '' && activeTab.url !== HOME_URL && !activeTab.url.startsWith('about:')) ||
    activeTab?.kind === 'terminal' ||
    ((activeTab?.kind === 'pdf' || activeTab?.kind === 'markdown') && activeTab.fileName !== null);
  // The History, Bookmarks and Secrets tabs are fixed tables: no zoom, laser pointer or export.
  const isTablePage = activeTab?.kind === 'history' || activeTab?.kind === 'bookmarks' || activeTab?.kind === 'secrets';
  // A terminal or a table tab is an app page, not a document: none of the page-marking tools apply to it.
  const isAppPage = activeTab?.kind === 'terminal' || isTablePage;
  const isHome = browserTab?.url === HOME_URL;
  // The trace view covers the page, so the tools that point at or mark it are locked while it's up (main turns any
  // that were on off: `TabManager.canEnableTool`). Pan and Select, which only set how the pointer acts, stay.
  const traceOpen = browserTab?.isTraceOpen ?? false;
  // The tab kinds with the Pan and Select pointer modes.
  const pointerModeTab =
    activeTab?.kind === 'pdf' || activeTab?.kind === 'markdown' || activeTab?.kind === 'browser' || activeTab?.kind === 'terminal'
      ? activeTab
      : null;
  // PDF bookmarks are files, not pages: the address bar and tab labels only ever deal in the page ones.
  const pageBookmarks = useMemo(() => bookmarks.filter((bookmark) => bookmark.kind === 'page'), [bookmarks]);
  const pdfBookmarks = useMemo(() => bookmarks.filter((bookmark) => bookmark.kind === 'pdf'), [bookmarks]);
  const markdownBookmarks = useMemo(() => bookmarks.filter((bookmark) => bookmark.kind === 'markdown'), [bookmarks]);
  // Whether a PDF's or note's file is bookmarked.
  const isFileBookmarked = (kind: 'pdf' | 'markdown', path: string | null): boolean =>
    path !== null && bookmarks.some((bookmark) => bookmark.kind === kind && bookmark.path === path);
  const handleReloadOrStop = (tab: TabState | null | undefined): void => {
    if (tab?.kind !== 'browser') {
      return;
    }
    if (tab.isLoading) {
      stop(tab.id);
    } else {
      reload(tab.id);
    }
  };

  // Already-bookmarked stays an instant toggle (no popup, nothing to
  // confirm) — the popup is only for the "not yet bookmarked" case, where
  // there's a real name/URL choice to make before committing.
  const handleToggleBookmark = (tab: TabState | null | undefined): void => {
    // The blank default page has no address to save.
    if (tab?.kind !== 'browser' || tab.url === HOME_URL) {
      return;
    }
    const bookmark = pageBookmarks.find((candidate) => candidate.url === tab.url);
    if (bookmark) {
      removeBookmark(bookmark.id);
      return;
    }
    const { id: tabId, url, title } = tab;
    void beginTabPreview(tabId).then((previewImage) => {
      setBookmarkPopup({ tabId, variant: 'page', url, title, previewImage });
    });
  };

  // Ctrl+Shift+B (main passes it on, from the menu or a page): the active tab's star, as if clicked — the popup asks
  // for the name. Read through a ref, so the listener always presses the star the tab shows now.
  const pressActiveStarRef = useRef<() => void>(() => {});
  pressActiveStarRef.current = () => {
    if (activeTab?.kind === 'pdf') {
      handleTogglePdfBookmark(activeTab);
    } else if (activeTab?.kind === 'markdown') {
      handleToggleMarkdownBookmark(activeTab);
    } else {
      handleToggleBookmark(activeTab);
    }
  };
  useEffect(() => window.portalogia.onBookmarkShortcut(() => pressActiveStarRef.current()), []);

  // A results page's star on a result not yet bookmarked: the same popup as the address bar's star, for the result's
  // own name and address rather than the tab's (main removes an existing bookmark itself, with no popup).
  useEffect(
    () =>
      window.portalogia.onOpenBookmarkPopup(({ tabId, title, url }) => {
        void beginTabPreview(tabId).then((previewImage) => {
          setBookmarkPopup({ tabId, variant: 'page', url, title, previewImage });
        });
      }),
    [beginTabPreview],
  );

  // The same shape as the page star: an already-bookmarked PDF un-bookmarks instantly; otherwise the
  // popup asks for the name first, with the file's path where a page shows its URL.
  const handleTogglePdfBookmark = (tab: TabState): void => {
    if (tab.kind !== 'pdf' || tab.filePath === null || tab.fileName === null) {
      return;
    }
    if (isFileBookmarked('pdf', tab.filePath)) {
      toggleBookmark(tab.id);
      return;
    }
    const { id: tabId, filePath, fileName } = tab;
    void beginTabPreview(tabId).then((previewImage) => {
      setBookmarkPopup({ tabId, variant: 'pdf', url: filePath, title: withoutExtension(fileName), previewImage });
    });
  };

  // The same again for a note: the popup asks for the name, with the file's path where a page shows its URL.
  const handleToggleMarkdownBookmark = (tab: TabState): void => {
    if (tab.kind !== 'markdown' || tab.filePath === null || tab.fileName === null) {
      return;
    }
    if (isFileBookmarked('markdown', tab.filePath)) {
      toggleBookmark(tab.id);
      return;
    }
    const { id: tabId, filePath, fileName } = tab;
    void beginTabPreview(tabId).then((previewImage) => {
      setBookmarkPopup({ tabId, variant: 'markdown', url: filePath, title: withoutExtension(fileName), previewImage });
    });
  };

  const handleSaveBookmark = (name: string, url: string): void => {
    if (!bookmarkPopup) {
      return;
    }
    if (bookmarkPopup.variant === 'markdown') {
      addMarkdownBookmark(bookmarkPopup.tabId, name);
    } else if (bookmarkPopup.variant === 'pdf') {
      // The path isn't editable, so only the name travels: main knows which file the tab has open.
      addPdfBookmark(bookmarkPopup.tabId, name);
    } else {
      addBookmark(name, url);
    }
    handleCloseBookmarkPopup();
  };

  const handleCloseBookmarkPopup = (): void => {
    if (!bookmarkPopup) {
      return;
    }
    const { tabId } = bookmarkPopup;
    closePopupAnimated('bookmark', () => {
      endTabPreview(tabId);
      setBookmarkPopup(null);
    });
  };

  // Clear History's confirmation: says how many visits would go, and deletes them only once "delete" is typed. Opens
  // over the History tab like the other popups (its native view comes off the window, a blurred still stands in).
  const [clearHistoryPopup, setClearHistoryPopup] = useState<{
    readonly tabId: string;
    readonly range: HistoryClearRange;
    readonly count: number | null;
    readonly previewImage: string | null;
  } | null>(null);

  const openClearHistory = (range: HistoryClearRange, tabId: string): void => {
    if (clearHistoryPopup) {
      return;
    }
    setClearHistoryPopup({ tabId, range, count: null, previewImage: null });
    void window.portalogia.countHistory(range).then((result) => {
      setClearHistoryPopup((current) => (current ? { ...current, count: result.ok ? result.data : 0 } : current));
    });
    void beginTabPreview(tabId).then((previewImage) => {
      setClearHistoryPopup((current) => (current ? { ...current, previewImage } : current));
    });
  };

  const closeClearHistory = (confirmed: boolean): void => {
    if (!clearHistoryPopup) {
      return;
    }
    const { tabId, range } = clearHistoryPopup;
    closePopupAnimated('clearHistory', () => {
      endTabPreview(tabId);
      setClearHistoryPopup(null);
      // Deleted once the History page is back in view, so its rows can be seen fading out.
      if (confirmed) {
        void window.portalogia.clearHistory(range);
      }
    });
  };

  /** When the address bar was last asked to take the caret, for one drawn just after (`wasAddressFocusJustAsked`). */
  const addressFocusAskedAtRef = useRef(Number.NEGATIVE_INFINITY);
  const wasAddressFocusJustAsked = useCallback(
    () => performance.now() - addressFocusAskedAtRef.current < ADDRESS_FOCUS_HANDOVER_MS,
    [],
  );

  /**
   * The address bar for a tab: the toolbar's, or the one centered over the page in Focus Mode (`FocusSearch`).
   * @param tab The tab (a web page's; any other, or none, gets an empty bar with nothing to bookmark or reload).
   * @param options How this one differs: whether Ctrl+/ comes to it, whether it takes the caret at once, what Escape
   *   and a submit do after their usual work.
   */
  const addressBarFor = (
    tab: TabState | null | undefined,
    options: {
      readonly takesFocusShortcut?: boolean;
      readonly autoFocus?: boolean;
      readonly onEscape?: () => void;
      readonly afterNavigate?: () => void;
    } = {},
  ): ReactNode => {
    const pageTab = tab?.kind === 'browser' ? tab : null;
    const pageIsHome = pageTab?.url === HOME_URL;
    const pageBookmark = pageTab ? (pageBookmarks.find((bookmark) => bookmark.url === pageTab.url) ?? null) : null;
    return (
      <AddressBar
        key={tab?.id ?? 'none'}
        tabId={pageTab?.id ?? null}
        url={pageIsHome ? '' : (pageTab?.url ?? '')}
        isLoading={pageTab?.isLoading ?? false}
        loadProgress={pageTab?.loadProgress ?? null}
        loadBytes={pageTab?.loadBytes ?? null}
        onNavigate={(input) => {
          if (!tab) {
            return;
          }
          navigate(tab.id, input);
          if (options.afterNavigate) {
            options.afterNavigate();
          } else {
            // A search or address submitted: the tab is focused, its page taking the keyboard.
            void window.portalogia.setContentState('focused', 'address-bar');
          }
        }}
        bookmarks={pageBookmarks}
        isBookmarked={pageBookmark !== null}
        canBookmark={pageTab !== null && !pageIsHome}
        bookmarkName={pageBookmark?.title ?? null}
        onToggleBookmark={() => handleToggleBookmark(tab)}
        canReload={pageTab !== null}
        onReloadOrStop={() => handleReloadOrStop(tab)}
        onStop={() => pageTab && stop(pageTab.id)}
        showModeToggle={pageTab !== null}
        addressMode={pageTab?.addressMode ?? 'url'}
        searchesExhausted={searchQuota.exhausted}
        searchesResetAt={searchQuota.resetsAt}
        onToggleAddressMode={() => pageTab && toggleAddressMode(pageTab.id)}
        takesFocusShortcut={options.takesFocusShortcut ?? true}
        wasFocusJustAsked={wasAddressFocusJustAsked}
        autoFocus={options.autoFocus ?? false}
        {...(options.onEscape ? { onEscape: options.onEscape } : {})}
      />
    );
  };

  /**
   * The toolbar's tools for the active tab (in split screen, the side used last): a PDF's or note's file bar and
   * buttons, a table tab's search, or a web page's navigation and address bar.
   */
  const tabToolsFor = (tab: TabState | null | undefined): ReactNode => {
    if (tab?.kind === 'pdf') {
      return (
        <PdfToolbar
          key={tab.id}
          tab={tab}
          isBookmarked={isFileBookmarked('pdf', tab.filePath)}
          onToggleBookmark={() => handleTogglePdfBookmark(tab)}
          pdfBookmarks={pdfBookmarks}
          onOpenBookmark={openPdfBookmark}
          onOpenPdfPath={openPdfPath}
          onNavigate={(id, direction) => (direction === -1 ? goBack(id) : goForward(id))}
          onRename={renamePdfFile}
        />
      );
    }
    if (tab?.kind === 'markdown') {
      return (
        <MarkdownToolbar
          key={tab.id}
          tab={tab}
          isBookmarked={isFileBookmarked('markdown', tab.filePath)}
          onToggleBookmark={() => handleToggleMarkdownBookmark(tab)}
          markdownBookmarks={markdownBookmarks}
          onOpenBookmark={openMarkdownBookmark}
          onOpenPath={openMarkdownPath}
          onNavigate={navigateMarkdownHistory}
          onRename={renameMarkdownFile}
        />
      );
    }
    if (tab?.kind === 'history') {
      return <HistoryToolbar key={tab.id} tab={tab} onRequestClear={(range) => openClearHistory(range, tab.id)} />;
    }
    if (tab?.kind === 'bookmarks') {
      return <BookmarksToolbar key={tab.id} tab={tab} />;
    }
    if (tab?.kind === 'secrets') {
      return <SecretsToolbar key={tab.id} tab={tab} />;
    }
    if (tab?.kind === 'terminal') {
      // Empty on purpose — occupies the same flex space NavControls + AddressBar would, so the page tools stay
      // right-aligned, without showing the tab's title text.
      return <span key={tab.id} className="toolbar__terminal-label" />;
    }
    const pageTab = tab?.kind === 'browser' ? tab : null;
    return (
      <>
        <NavControls
          canGoBack={pageTab?.canGoBack ?? false}
          canGoForward={pageTab?.canGoForward ?? false}
          onBack={() => tab && goBack(tab.id)}
          onForward={() => tab && goForward(tab.id)}
        />
        {/* Remounted per tab (via key) so its draft text never leaks between tabs. In Focus Mode it's out of sight, so
            Ctrl+/ opens the centered one instead (`FocusSearch`), and while that's up this one steps aside. */}
        {!focusSearch && addressBarFor(tab, { takesFocusShortcut: !focusMode })}
      </>
    );
  };

  /**
   * One tab's own page tools (`TabActions`): the ad blocker for its site, and its zoom.
   * @param tab The tab.
   * @param zoom Its zoom and how to change it.
   * @param afterAdBlock The window's own buttons, placed after the ad blocker in `PageActions`' strip.
   */
  const tabActionsFor = (
    tab: TabState | null | undefined,
    zoom: { readonly percent: number; readonly zoomIn: () => void; readonly zoomOut: () => void; readonly set: (percent: number) => void },
    afterAdBlock?: ReactNode,
  ): ReactNode => {
    const pageTab = tab?.kind === 'browser' ? tab : null;
    // A page opened from the computer has no site: its address is a random id, so no QR code, autofill or ad blocker.
    const localPage = pageTab !== null && isLocalPageUrl(pageTab.url) ? pageTab : null;
    const site = localPage ? null : hostOfUrl(pageTab?.url);
    const siteAllowed = site !== null && adBlock.allowedSites.includes(site);
    const tablePage = tab?.kind === 'history' || tab?.kind === 'bookmarks' || tab?.kind === 'secrets';
    return (
      <TabActions
        onSaveQrCode={pageTab && !localPage && pageTab.url !== HOME_URL ? () => window.portalogia.saveQrCode(pageTab.id) : null}
        localNetwork={
          localPage
            ? {
                allowed: localPage.localNetwork,
                onToggle: () => void window.portalogia.setLocalNetwork(localPage.id, !localPage.localNetwork),
              }
            : null
        }
        autofill={
          pageTab && site !== null && pageTab.url !== HOME_URL
            ? {
                on: pageTab.autofill,
                onToggle: () => void window.portalogia.setAutofill(pageTab.id, !pageTab.autofill),
              }
            : null
        }
        showAdBlock={site !== null && pageTab?.url !== HOME_URL}
        adBlockActive={adBlock.enabled && !siteAllowed}
        adBlockGloballyOff={!adBlock.enabled}
        adBlockBlockedCount={tab ? (adBlock.blockedByTab[tab.id] ?? 0) : 0}
        adBlockSite={site ?? ''}
        onToggleAdBlock={() => site && window.portalogia.setAdBlockSiteAllowed(site, !siteAllowed)}
        showZoom={!tablePage}
        canZoom={tab !== undefined}
        zoomPercent={zoom.percent}
        onZoomOut={zoom.zoomOut}
        onZoomIn={zoom.zoomIn}
        onSetZoom={zoom.set}
        noteWidth={
          tab?.kind === 'markdown' && tab.fileName !== null
            ? {
                percent: tab.contentWidth,
                minPercent: tab.contentWidthMin,
                enabled: tab.display === 'formatted',
                onChange: (percent: number) => void window.portalogia.setMarkdownContentWidth(tab.id, percent),
              }
            : null
        }
        inStrip
        afterAdBlock={afterAdBlock}
      />
    );
  };
  const activeZoom = { percent: zoomPercent, zoomIn, zoomOut, set: (percent: number) => setZoom(percent) };

  // The frames move with the split: the two come apart from one (`entering`), or the one left widens back out of
  // its half as they come back together — out of the left half, or the right if that side was kept.
  const [shownSplit, setShownSplit] = useState(splitView);
  const [frameMotion, setFrameMotion] = useState<'entering' | 'joining-left' | 'joining-right' | null>(null);
  if (shownSplit?.primaryTabId !== splitView?.primaryTabId || shownSplit?.secondaryTabId !== splitView?.secondaryTabId) {
    if ((shownSplit === null) !== (splitView === null)) {
      setFrameMotion(splitView ? 'entering' : shownSplit?.secondaryTabId === activeTabId ? 'joining-right' : 'joining-left');
    }
    setShownSplit(splitView);
  }

  // A note's or PDF's own file actions, in the Tools sidebar: a note's New, Open, Close and Delete (its Export menu
  // follows them); a PDF's Open, Close, Delete and Export; a web page's Open, Home and Trace (its Export menu follows).
  // The tools by the tab's state (`ContentState`): the annotation tools and the laser pointer only while it's being
  // edited, Pan and Select while it's focused or edited, and the Page (or File) section only while it's unfocused.
  const editing = contentState === 'editing';
  // The focused state keeps the frame lit in the accent even once the keyboard has left the page (a click on the
  // chrome or another app). Only for a tab with states: one without reports `'focused'` all the time.
  const focusedStateLit = contentHasStates && contentState === 'focused';
  // The page the pointer is over (main reports it): a tab with nothing loaded, which has no states, glows on hover.
  const [hoveredContentTabId, setHoveredContentTabId] = useState<string | null>(null);
  useEffect(() => window.portalogia.onContentPointer(setHoveredContentTabId), []);
  // A tab with nothing loaded has no states: its Page (or File) section is simply there to use (Open, above all).
  const pageSectionLive = contentState === 'unfocused' || !contentHasStates;
  const fileActions = ((): readonly ToolsBarAction[] => {
    // A web tab's: open a page saved on the computer, go home, and trace the site — all just above its Export menu.
    if (activeTab?.kind === 'browser') {
      const { id } = activeTab;
      // Only once the page has finished loading (main checks the same: `TabManager.toggleTrace`); once open, it's
      // always there to close the view again.
      const canToggleTrace = activeTab.isTraceOpen || (activeTab.canTrace && !activeTab.isLoading);
      const traceLabel = activeTab.isTraceOpen ? 'Close site trace' : 'Trace site';
      return [
        {
          id: 'page-open',
          name: 'Open',
          icon: <FileOpenIcon />,
          disabled: false,
          tooltip: `Open a web page saved on this computer (${shortcutOf('openFile')})`,
          onClick: () => openLocalPage(id),
        },
        {
          id: 'page-home',
          name: 'Home',
          icon: <HomeIcon />,
          disabled: isHome,
          tooltip: `Home (${shortcutOf('home')})`,
          onClick: () => navigate(id, HOME_URL),
        },
        {
          id: 'page-trace',
          name: 'Trace',
          label: traceLabel,
          icon: <TraceIcon />,
          disabled: !canToggleTrace,
          tooltip: `${traceLabel} (${shortcutOf('traceSite')})`,
          onClick: () => toggleTrace(id),
        },
      ];
    }
    if (activeTab?.kind !== 'markdown' && activeTab?.kind !== 'pdf') {
      return [];
    }
    const { id, kind } = activeTab;
    const noFile = activeTab.fileName === null;
    const what = kind === 'pdf' ? 'PDF' : 'note';
    const actions: ToolsBarAction[] = [];
    if (kind === 'markdown') {
      actions.push({
        id: 'file-new',
        name: 'New',
        icon: <FileNewIcon />,
        disabled: false,
        tooltip: 'Create a new note',
        onClick: () => newMarkdownFile(id),
      });
    }
    actions.push(
      {
        id: 'file-open',
        name: 'Open',
        icon: <FileOpenIcon />,
        disabled: false,
        tooltip: `Open a ${what} (${shortcutOf('openFile')})`,
        onClick: () => (kind === 'pdf' ? openPdfFile(id) : openMarkdownFile(id)),
      },
      {
        id: 'file-close',
        name: 'Close',
        icon: <FileCloseIcon />,
        disabled: noFile,
        tooltip: `Close the open ${what} (${shortcutOf('closeFile')})`,
        onClick: () => (kind === 'pdf' ? closePdfFile(id) : closeMarkdownFile(id)),
      },
      {
        id: 'file-delete',
        name: 'Delete',
        icon: <TrashIcon />,
        disabled: noFile,
        tooltip: `Delete the open ${what}`,
        onClick: () => openDeleteNote(id),
      },
    );
    if (kind === 'pdf') {
      actions.push({
        id: 'file-export',
        name: 'Export',
        icon: <ExportIcon />,
        disabled: noFile,
        tooltip: 'Export a copy with crops, drawings, text boxes and highlights',
        onClick: () => exportPdfFile(id),
      });
    }
    return actions;
  })();

  // A note's own sections in the Tools sidebar, between the tools and its file actions: first its View/Edit and
  // Formatted/Raw buttons, each named and drawn for the state the note is in and flipping it on a click; then its
  // formatting buttons, which work while it's being edited.
  const noteSections = ((): readonly ToolsBarSection[] => {
    if (activeTab?.kind !== 'markdown') {
      return [];
    }
    const { id, mode, display } = activeTab;
    const noFile = activeTab.fileName === null;
    const editing = mode === 'edit';
    const raw = display === 'raw';
    const modes: ToolsBarAction[] = [
      {
        id: 'note-mode',
        name: editing ? 'Editing' : 'Viewing',
        label: editing ? 'Switch to viewing' : 'Switch to editing',
        icon: editing ? <NoteEditIcon /> : <EyeIcon />,
        disabled: noFile,
        tooltip: `${editing ? 'Editing: switch to viewing, read-only' : 'Viewing: switch to editing'} (${shortcutOf('toggleNoteMode')})`,
        onClick: () => setMarkdownMode(id, editing ? 'view' : 'edit'),
      },
      {
        id: 'note-display',
        name: raw ? 'Raw' : 'Formatted',
        label: raw ? 'Show the formatted note' : 'Show the raw text',
        icon: raw ? <RawIcon /> : <FormattedIcon />,
        disabled: noFile,
        tooltip: raw ? 'Raw text: switch to the formatted note' : 'Formatted note: switch to the raw text',
        onClick: () => setMarkdownDisplay(id, raw ? 'formatted' : 'raw'),
      },
    ];
    const format = (action: MarkdownFormatAction, name: string, icon: ReactNode, tooltip: string): ToolsBarAction => ({
      id: `format-${action}`,
      name,
      icon,
      // Formatting edits the note, so only while it's open for editing.
      disabled: noFile || !editing,
      tooltip: editing ? tooltip : `${tooltip}: switch to editing first`,
      onClick: () => formatMarkdown(id, action),
    });
    const formatting: ToolsBarAction[] = [
      format('heading', 'Heading', <HeadingIcon />, `Heading size: pick one (${shortcutOf('heading1')} to ${shortcutOf('heading6')}; ${shortcutOf('heading0')} for text)`),
      format('bold', 'Bold', <BoldIcon />, `Bold (${shortcutOf('bold')})`),
      format('italic', 'Italic', <ItalicIcon />, `Italic (${shortcutOf('italic')})`),
      format('link', 'Link', <LinkIcon />, `Make a link (${shortcutOf('link')})`),
      format('bulletList', 'Bullets', <BulletListIcon />, `Bulleted list (${shortcutOf('bulletList')})`),
      format('orderedList', 'Numbered', <NumberedListIcon />, `Numbered list (${shortcutOf('orderedList')})`),
      format('taskList', 'Checklist', <ChecklistIcon />, `Checklist (${shortcutOf('taskList')})`),
      format('callout', 'Callout', <CalloutIcon />, `Callout: pick a type (${shortcutOf('callout')})`),
      format('divider', 'Divider', <DividerIcon />, `Horizontal divider (${shortcutOf('divider')})`),
      format('code', 'Code block', <CodeBlockIcon />, `Code block (${shortcutOf('code')})`),
      format('latex', 'LaTeX block', <LatexIcon />, `LaTeX block (${shortcutOf('latex')})`),
      format('table', 'Table', <TableIcon />, 'Insert a table at the caret'),
      format('image', 'Picture', <ImageIcon />, `Insert a picture from a file (${shortcutOf('image')})`),
      format('html', 'Raw HTML', <HtmlIcon />, `Raw HTML block (${shortcutOf('html')})`),
    ];
    return [
      { title: 'Mode', actions: modes },
      { title: 'Format', actions: formatting },
    ];
  })();

  // A note's or PDF's Delete: confirmed the same way as Clear History (typing "delete"), over its tab, before its
  // file goes to the Recycle Bin.
  const [deleteNotePopup, setDeleteNotePopup] = useState<{
    readonly tabId: string;
    readonly kind: 'markdown' | 'pdf';
    readonly fileName: string;
    readonly previewImage: string | null;
  } | null>(null);

  const openDeleteNote = (tabId: string): void => {
    const tab = tabs.find((candidate) => candidate.id === tabId);
    if (deleteNotePopup || (tab?.kind !== 'markdown' && tab?.kind !== 'pdf') || tab.fileName === null) {
      return;
    }
    setDeleteNotePopup({ tabId, kind: tab.kind, fileName: tab.fileName, previewImage: null });
    void beginTabPreview(tabId).then((previewImage) => {
      setDeleteNotePopup((current) => (current ? { ...current, previewImage } : current));
    });
  };

  // Revert annotations takes every mark off the page, so it's confirmed the same way: by typing "revert". The Tools
  // sidebar's Revert opens it, and so does its shortcut (main asks, `onRevertRequested`).
  const [revertPopup, setRevertPopup] = useState<{ readonly tabId: string; readonly previewImage: string | null } | null>(null);

  const openRevert = (): void => {
    const tabId = activeTabId;
    if (revertPopup || !tabId) {
      return;
    }
    setRevertPopup({ tabId, previewImage: null });
    void beginTabPreview(tabId).then((previewImage) => {
      setRevertPopup((current) => (current ? { ...current, previewImage } : current));
    });
  };

  const closeRevert = (confirmed: boolean): void => {
    if (!revertPopup) {
      return;
    }
    const { tabId } = revertPopup;
    closePopupAnimated('revert', () => {
      endTabPreview(tabId);
      setRevertPopup(null);
      // Reverted once the page is back in view, so its marks can be seen going.
      if (confirmed) {
        revertPage(tabId);
      }
    });
  };

  // The latest `openRevert` for the shortcut's listener, which subscribes once.
  const openRevertRef = useRef(openRevert);
  openRevertRef.current = openRevert;
  useEffect(() => window.portalogia.onRevertRequested(() => openRevertRef.current()), []);

  // A Secrets tab's ×: confirmed the same way as Revert, by typing "delete", over its tab. Main asks
  // (`onSecretDeleteRequested`), since the × is in the Secrets tab's own page, not the chrome.
  const [deleteSecretPopup, setDeleteSecretPopup] = useState<{
    readonly tabId: string;
    readonly secretId: string;
    readonly name: string;
    readonly previewImage: string | null;
  } | null>(null);

  const openDeleteSecret = (request: SecretDeleteRequest): void => {
    if (deleteSecretPopup) {
      return;
    }
    setDeleteSecretPopup({ ...request, previewImage: null });
    void beginTabPreview(request.tabId).then((previewImage) => {
      setDeleteSecretPopup((current) => (current ? { ...current, previewImage } : current));
    });
  };

  const closeDeleteSecret = (confirmed: boolean): void => {
    if (!deleteSecretPopup) {
      return;
    }
    const { tabId, secretId } = deleteSecretPopup;
    closePopupAnimated('deleteSecret', () => {
      endTabPreview(tabId);
      setDeleteSecretPopup(null);
      // Deleted once the table is back in view, so the row can be seen going.
      if (confirmed) {
        deleteSecret(tabId, secretId);
      }
    });
  };

  const openDeleteSecretRef = useRef(openDeleteSecret);
  openDeleteSecretRef.current = openDeleteSecret;
  useEffect(() => window.portalogia.onSecretDeleteRequested((request) => openDeleteSecretRef.current(request)), []);

  const closeDeleteNote = (confirmed: boolean): void => {
    if (!deleteNotePopup) {
      return;
    }
    const { tabId, kind } = deleteNotePopup;
    closePopupAnimated('deleteNote', () => {
      endTabPreview(tabId);
      setDeleteNotePopup(null);
      if (confirmed) {
        void (kind === 'pdf' ? window.portalogia.deletePdfFile(tabId) : window.portalogia.deleteMarkdownFile(tabId));
      }
    });
  };

  // Opens over whichever kind of tab is showing, so the tab's native view comes off the window first (it would paint above
  // this popup and swallow its clicks) and a still of its last frame stands in behind it — same as the bookmark popup.
  const openTabSearch = (): void => {
    if (tabSearch) {
      return;
    }
    const tabId = activeTabId;
    if (!tabId) {
      setTabSearch({ tabId: null, previewImage: null });
      return;
    }
    // Set at once, before the capture resolves, so a second press while it's in flight doesn't open another.
    setTabSearch({ tabId, previewImage: null });
    void beginTabPreview(tabId).then((previewImage) => {
      setTabSearch((current) => (current ? { tabId, previewImage } : current));
    });
  };

  // Ctrl+/ in Focus Mode: the toolbar is out of sight, so the address bar comes up in the middle of the page instead,
  // its suggestions below it, over a blurred still of the page — the tab search's backdrop. Only a web page (or an
  // empty window) has the address bar; a note's or PDF's own box answers the key itself.
  const openFocusSearch = (): void => {
    const tab = activeTab;
    if (focusSearch || !tab || tab.kind !== 'browser') {
      return;
    }
    const tabId = tab.id;
    // Set at once, before the capture resolves, so a second press while it's in flight doesn't open another.
    setFocusSearch({ tabId, previewImage: null });
    void beginTabPreview(tabId).then((previewImage) => {
      setFocusSearch((current) => (current ? { tabId, previewImage } : current));
    });
  };
  const openFocusSearchRef = useRef(openFocusSearch);
  openFocusSearchRef.current = openFocusSearch;
  const focusModeRef = useRef(focusMode);
  focusModeRef.current = focusMode;
  useEffect(
    () =>
      window.portalogia.onFocusAddressBar(() => {
        addressFocusAskedAtRef.current = performance.now();
        // Settings is open: Ctrl+/ goes to its search box, not the centred address bar.
        if (focusModeRef.current && !isSettingsOpen()) {
          openFocusSearchRef.current();
        }
      }),
    [],
  );

  /**
   * Closes the centered address bar, the page's live view coming back once its motion ends.
   * @param navigated Whether an address or search was submitted: the tab is then focused, its page taking the keyboard.
   */
  const closeFocusSearch = (navigated: boolean): void => {
    if (!focusSearch) {
      return;
    }
    const { tabId } = focusSearch;
    closePopupAnimated('focusSearch', () => {
      endTabPreview(tabId);
      setFocusSearch(null);
      if (navigated) {
        void window.portalogia.setContentState('focused', 'address-bar');
      }
    });
  };

  // Jumping to a tab: it's activated first, so the view `endTabPreview` re-shows (the old active tab's) is only
  // put back if the search ended on that same tab — otherwise main finds it's no longer the active one and leaves it be.
  const closeTabSearch = (jumpTo: string | null): void => {
    if (!tabSearch) {
      return;
    }
    const { tabId } = tabSearch;
    closePopupAnimated('tabSearch', () => {
      if (jumpTo) {
        activateTab(jumpTo);
      }
      if (tabId) {
        endTabPreview(tabId);
      }
      setTabSearch(null);
    });
  };

  // Opens like the tab search: the active tab's native view comes off the window and a blurred still of it stands in.
  const openWorkspaceImages = (): void => {
    // Pressed again while open — the button, or Ctrl+Shift+S — it closes, rather than ignoring the press.
    if (imagesPopup) {
      closeWorkspaceImages(null);
      return;
    }
    const tabId = activeTabId;
    if (!tabId) {
      setImagesPopup({ tabId: null, previewImage: null });
      return;
    }
    setImagesPopup({ tabId, previewImage: null });
    void beginTabPreview(tabId).then((previewImage) => {
      setImagesPopup((current) => (current ? { tabId, previewImage } : current));
    });
  };

  // Opens like the workspace images: the active tab's view comes off the window and a blurred still of it stands in.
  // Pressed again while open, it closes.
  const openSettings = (): void => {
    if (settingsPopup) {
      closeSettings();
      return;
    }
    const tabId = activeTabId;
    setSettingsPopup({ tabId, previewImage: null });
    if (tabId) {
      void beginTabPreview(tabId).then((previewImage) => {
        setSettingsPopup((current) => (current ? { tabId, previewImage } : current));
      });
    }
  };

  const closeSettings = (): void => {
    if (!settingsPopup) {
      return;
    }
    const { tabId } = settingsPopup;
    closePopupAnimated('settings', () => {
      if (tabId) {
        endTabPreview(tabId);
      }
      setSettingsPopup(null);
    });
  };

  // Opening an image makes a new workspace, so the tab left behind is only put back if it is still the active one (main checks).
  const closeWorkspaceImages = (openId: string | null): void => {
    if (!imagesPopup) {
      return;
    }
    const { tabId } = imagesPopup;
    closePopupAnimated('images', () => {
      if (openId) {
        openWorkspaceImage(openId);
      }
      if (tabId) {
        endTabPreview(tabId);
      }
      setImagesPopup(null);
    });
  };

  useEffect(() => window.portalogia.onOpenWorkspaceImages(openWorkspaceImages));

  // Where the active tab can go: every other workspace with room for one more tab, in the sidebar's order.
  const moveDestinations: readonly MoveTabDestination[] = (() => {
    const own = activeTab?.workspaceId;
    return workspaces
      .filter((workspace) => workspace.id !== own)
      .map((workspace) => ({ workspace, tabCount: tabs.filter((tab) => tab.workspaceId === workspace.id).length }))
      .filter(({ tabCount }) => tabCount < maxTabs);
  })();

  // Opens like the workspace images: the active tab's view comes off the window and a blurred still of it stands in.
  const openMoveTab = (): void => {
    if (movePopup) {
      closeMoveTab(null);
      return;
    }
    const tabId = activeTabId;
    if (!tabId) {
      return;
    }
    setMovePopup({ tabId, previewImage: null });
    void beginTabPreview(tabId).then((previewImage) => {
      setMovePopup((current) => (current ? { tabId, previewImage } : current));
    });
  };

  // A move takes the tab out of this workspace, so the still is only put back if the tab is still the active one
  // (main checks).
  const closeMoveTab = (workspaceId: string | null): void => {
    if (!movePopup) {
      return;
    }
    const { tabId } = movePopup;
    closePopupAnimated('moveTab', () => {
      if (workspaceId) {
        moveTabToWorkspace(tabId, workspaceId);
      }
      endTabPreview(tabId);
      setMovePopup(null);
    });
  };

  // Like the bookmark popup, the editor covers whichever kind of tab is showing, so that tab's native view comes off
  // the window first and a still of its last frame stands in behind the popup.
  const openWorkspaceEditor = (workspaceId: string): void => {
    if (workspaceEdit) {
      return;
    }
    const tabId = activeTabId;
    // Set at once, before the capture resolves, so a second press while it is in flight does not open another.
    setWorkspaceEdit({ workspaceId, tabId, previewImage: null });
    if (tabId) {
      void beginTabPreview(tabId).then((previewImage) => {
        setWorkspaceEdit((current) => (current ? { ...current, previewImage } : current));
      });
    }
  };

  const closeWorkspaceEditor = (): void => {
    if (!workspaceEdit) {
      return;
    }
    const { tabId } = workspaceEdit;
    closePopupAnimated('workspaceEdit', () => {
      if (tabId) {
        endTabPreview(tabId);
      }
      setWorkspaceEdit(null);
    });
  };

  const handleSaveWorkspace = (name: string, color: string, icon: string): void => {
    if (workspaceEdit) {
      updateWorkspace(workspaceEdit.workspaceId, { name, color, icon });
    }
    closeWorkspaceEditor();
  };

  // The keyboard command (Ctrl+Shift+E) is an Electron menu accelerator for the same reason Search Tabs is: a focused
  // tab would swallow a renderer-level keydown. It always means the active workspace.
  useEffect(() => window.portalogia.onEditWorkspace(() => openWorkspaceEditor(activeWorkspaceId)));

  // The chrome window can lose OS focus to whatever tab's WebContentsView
  // the user last clicked into, so the "Search Tabs" keyboard shortcut is
  // an Electron menu accelerator (see buildMenu.ts) that reaches here via
  // this push instead of a renderer-level keydown listener, which a
  // focused tab would simply swallow.
  useEffect(() => window.portalogia.onOpenTabSearch(openTabSearch));

  return (
    <div className="app-shell" data-settings-open={settingsPopup ? '' : undefined}>
      <div className={`app${focusMode ? ' app--focus-mode' : ''}`}>
        {/* Both bars stay mounted and slide away together as one unit in
            Focus Mode (see `.app__bar` in app.css) rather than unmounting,
            so there's something to animate instead of an instant cut —
            the page then fills the window (which keeps its own size; see
            `setFocusMode` in TabManager.ts) with nothing of the chrome
            left. Escape/Ctrl+Shift+F exit it. */}
        <div className="app__bar">
          {/* The frameless window's own drag region (see MainWindow.ts's
              `frame: false`) — the tab strip shares this row with
              WindowControls rather than sitting on a row of its own, so
              whatever space the tabs don't fill stays draggable, including
              a native double-click-to-maximize there. Tabs themselves opt
              out of dragging (see tab-bar.css) so clicking and reordering
              them still works. */}
          <div ref={titlebarRef} className={`titlebar pointer-glow-host${pointerOnTitlebar ? ' pointer-glow-host--pointer-inside titlebar--pointer-inside' : ''}`}>
            {/* Mist drifting along the row, then the accent glowing around the pointer, both under the tabs and buttons. */}
            <Mist variant="row" />
            <div className="pointer-glow" aria-hidden="true" />
            <TabBar
              tabs={workspaceTabs}
              workspaceId={activeWorkspaceId}
              bookmarks={pageBookmarks}
              activeTabId={activeTabId}
              selectedTabIds={selectedTabIds}
              onToggleSelect={toggleTabSelection}
              onSelectRange={selectTabRange}
              onActivate={activateTab}
              onClose={closeTab}
              onReorder={moveTab}
              grabbedTabId={grabbedTabId}
              pairTabIds={splitPair ? [splitPair.primaryTabId, splitPair.secondaryTabId] : null}
              splitTabIds={splitView ? [splitView.primaryTabId, splitView.secondaryTabId] : []}
            />
            <div className="titlebar__corner">
              <TitlebarClock />
              <WindowControls
                // A window per workspace: room for another only while some workspace is neither this window's nor
                // another's.
                canOpenNewWindow={workspaces.length - takenWorkspaceIds.length > 1}
                onOpenNewWindow={openNewWindow}
              />
            </div>
          </div>
          {/* In split screen too, only the active side's tools: the side whose stats the bottom bar shows. */}
          <div className="toolbar">
            {tabToolsFor(activeTab)}
            <PageActions
              tabActions={(windowButtons) => tabActionsFor(activeTab, activeZoom, windowButtons)}
              focusMode={focusMode}
              theme={theme}
              splitActive={splitView !== null}
              canSplit={tabSelectionOrder.length === 2}
              onToggleSplit={toggleSplitScreen}
              // Main refuses a tab past the workspace's limit, as the tab row's "+" button does (Settings → Layout).
              canDuplicate={activeTabId !== null && workspaceTabs.length < maxTabs}
              canMoveTab={activeTabId !== null && moveDestinations.length > 0}
              onMoveTab={openMoveTab}
              onDuplicateTab={() => {
                if (activeTabId) {
                  duplicateTab(activeTabId);
                }
              }}
              onSwapSplit={swapSplitSides}
              searchWithGoogle={searchEngine === 'google'}
              onToggleSearchWithGoogle={() => setSearchEngine(searchEngine === 'google' ? 'portalogia' : 'google')}
              onOpenTabSearch={openTabSearch}
              findOpen={findOpen}
              canFind={canFind}
              onToggleFind={() => setFind(!findOpen)}
              onToggleFocusMode={() => setFocusMode(!focusMode)}
              onToggleTheme={toggleTheme}
              settingsOpen={settingsPopup !== null}
              onOpenSettings={openSettings}
            />
          </div>
        </div>
      </div>
      <div className={`main-row${settings.layout.sidebarsSwapped ? ' main-row--swapped' : ''}`}>
        {/* The metal flowing behind every tab, seen in the margin around its frame (and behind the stat bar's strip).
            It spans the whole row, under both sidebars, rather than just the tab area: a sidebar's slide then only
            uncovers or covers more of it, where sizing it to the tab area redrew and rescaled it every frame. */}
        {/* Settings → Color → Moving backgrounds: off leaves the plain toolbar colour. */}
        {settings.color.backgroundsEnabled && <MetalBackground speed={settings.color.backgroundSpeed} />}
        {/* Stays mounted (same reasoning as `.app__bar` above) so Focus
            Mode's slide-away reuses the sidebar's existing Ctrl+L
            transition (see `.sidebar--hidden` in workspace-bar.css)
            instead of an instant cut — Focus Mode counts as "hidden" here
            regardless of the user's own Ctrl+L choice, same as
            TabManager's `targetLeftInset`. */}
        <WorkspaceBar
          workspaces={workspaces}
          savedImageIds={savedWorkspaceImages}
          activeWorkspaceId={activeWorkspaceId}
          takenWorkspaceIds={takenWorkspaceIds}
          sidebarVisible={sidebarVisible && !focusMode}
          focusMode={focusMode}
          selectedWorkspaceIds={selectedWorkspaceIds}
          onToggleSelect={toggleWorkspaceSelection}
          onSelectRange={selectWorkspaceRange}
          onSwitch={switchWorkspace}
          onCreate={() => createWorkspace()}
          onRename={renameWorkspace}
          onMove={moveWorkspace}
          onEdit={openWorkspaceEditor}
          onRemove={removeWorkspace}
          onSaveImage={saveWorkspaceImage}
          onRemoveImage={removeWorkspaceImage}
          onOpenImages={openWorkspaceImages}
          onToggleSidebar={toggleSidebar}
        />
        {/* Every tab, browser or terminal, renders below via the main
            process's own native WebContentsViews, positioned directly
            beneath this area by TabManager — see App's doc comment.
            `BookmarkPopup` is the one thing actually in this DOM node: it
            needs to cover exactly the page area (not the toolbar/sidebar
            too), and this element's bounds already match that natively —
            same area the hidden `WebContentsView` it's standing in for
            would otherwise occupy. */}
        <div
          className="tab-content"
          // Where the page sits, for the popups' blurred still (bookmark-popup.css): in the chrome's frame (a web
          // page), in its own (any other tab), or both sides of a split across the area.
          data-frame={splitView ? 'split' : activeTab?.kind === 'browser' ? 'web' : 'page'}
          data-focus-mode={focusMode || undefined}
        >
          {/* The border of the frame a web page sits in (main places the page's view just inside it); a note, PDF,
              terminal or History page draws its own frame. Focus Mode keeps it, down to the window's bottom (there's
              no stat bar), so the background still shows around the page — except in split screen. */}
          {!(focusMode && splitView) &&
            (splitView ? (
              // Split screen: a frame for each side showing a web page (a note, PDF or terminal draws its own), lit on
              // whichever side has the keyboard.
              ([
                [splitView.primaryTabId, 'left'],
                [splitView.secondaryTabId, 'right'],
              ] as const).map(([tabId, side]) =>
                tabs.find((tab) => tab.id === tabId)?.kind === 'browser' ? (
                  <div
                    key={side}
                    className={`tab-content__frame tab-content__frame--split-${side}${tabId === activeTabId && contentState === 'editing' ? ' tab-content__frame--editing' : focusedTabId === tabId || (focusedTabId === null && tabId === activeTabId && focusedStateLit) ? ' tab-content__frame--focused' : tabId === activeTabId && !contentHasStates && hoveredContentTabId === tabId ? ' tab-content__frame--hovered' : ''}${frameMotion === 'entering' ? ' tab-content__frame--entering' : ''}`}
                    aria-hidden="true"
                    onAnimationEnd={() => setFrameMotion(null)}
                  />
                ) : null,
              )
            ) : (
              activeTab?.kind === 'browser' && (
                <div
                  className={`tab-content__frame${focusMode ? ' tab-content__frame--focus-mode' : ''}${contentState === 'editing' ? ' tab-content__frame--editing' : contentFocused || focusedStateLit ? ' tab-content__frame--focused' : !contentHasStates && hoveredContentTabId === activeTab.id ? ' tab-content__frame--hovered' : ''}${frameMotion === 'joining-left' ? ' tab-content__frame--joining' : ''}${frameMotion === 'joining-right' ? ' tab-content__frame--joining-right' : ''}`}
                  aria-hidden="true"
                  onAnimationEnd={() => setFrameMotion(null)}
                />
              )
            ))}
          {/* The tab's pages in picture, standing in for them while the sidebar slides. */}
          <ContentSnapshot />
          {/* An unfocused tab's page, as a blurred still in its place: a left click focuses it, a right click edits it. */}
          <UnfocusCover />
          {/* In the strip main keeps free below a web page; a note, PDF or terminal draws its own — except in split
              screen, where this one bar runs the whole way across with the stats of the side used last, and while the
              tab is unfocused, when its page (bar and all) is hidden under its blurred still. Focus Mode shows none. */}
          {activeTab?.kind === 'browser' && !focusMode && (
            <WebStatusBar stats={!settings.layout.statusHidden.includes('pageStats') && pageStats?.tabId === activeTab.id ? pageStats.stats : null} contentState={contentState} contentHasStates={contentHasStates} />
          )}
          {activeTab &&
            (activeTab.kind === 'pdf' || activeTab.kind === 'markdown' || activeTab.kind === 'terminal') &&
            (splitView || contentState === 'unfocused') &&
            !focusMode && (
              <ItemsStatusBar
                items={pageStats?.tabId === activeTab.id ? pageStats.items : null}
                contentState={contentState}
                contentHasStates={contentHasStates}
                // The pointer's position stays put, and a note's or PDF's scroll range after it; a terminal has none.
                pinnedCount={activeTab.kind === 'terminal' ? 1 : 2}
                label={
                  activeTab.kind === 'pdf'
                    ? 'PDF statistics'
                    : activeTab.kind === 'markdown'
                      ? 'Note statistics'
                      : activeTab.kind === 'terminal'
                        ? 'Terminal statistics'
                        : 'Statistics'
                }
              />
            )}
          {bookmarkPopup && (
            <PopupTransition closing={closingPopups.has('bookmark')} onExited={() => finishPopupClose('bookmark')}>
              <BookmarkPopup
                variant={bookmarkPopup.variant}
                url={bookmarkPopup.url}
                title={bookmarkPopup.title}
                previewImage={bookmarkPopup.previewImage}
                onSave={handleSaveBookmark}
                onClose={handleCloseBookmarkPopup}
              />
            </PopupTransition>
          )}
          {workspaceEdit && (
            <PopupTransition closing={closingPopups.has('workspaceEdit')} onExited={() => finishPopupClose('workspaceEdit')}>
              <WorkspaceEditPopup
                // Keyed so reopening for another workspace starts from that one's values.
                key={workspaceEdit.workspaceId}
                workspace={workspaces.find((workspace) => workspace.id === workspaceEdit.workspaceId) ?? workspaces[0]!}
                previewImage={workspaceEdit.previewImage}
                onSave={handleSaveWorkspace}
                onClose={closeWorkspaceEditor}
              />
            </PopupTransition>
          )}
          {movePopup && (
            <PopupTransition closing={closingPopups.has('moveTab')} onExited={() => finishPopupClose('moveTab')}>
              <MoveTabPopup
                destinations={moveDestinations}
                maxTabs={maxTabs}
                tabTitle={tabs.find((tab) => tab.id === movePopup.tabId)?.title || 'New Tab'}
                previewImage={movePopup.previewImage}
                onMove={(workspaceId) => closeMoveTab(workspaceId)}
                onClose={() => closeMoveTab(null)}
              />
            </PopupTransition>
          )}
          {settingsPopup && (
            <PopupTransition closing={closingPopups.has('settings')} onExited={() => finishPopupClose('settings')}>
              <SettingsPopup
                previewImage={settingsPopup.previewImage}
                onClose={closeSettings}
                searchEngine={searchEngine}
                setSearchEngine={(engine) => void setSearchEngine(engine)}
                searchQuota={searchQuota}
              />
            </PopupTransition>
          )}
          {imagesPopup && (
            <PopupTransition closing={closingPopups.has('images')} onExited={() => finishPopupClose('images')}>
              <WorkspaceImagesPopup
                images={workspaceImages}
                previewImage={imagesPopup.previewImage}
                onOpen={(id) => closeWorkspaceImages(id)}
                onRemove={removeWorkspaceImage}
                onRename={renameWorkspaceImage}
                onClose={() => closeWorkspaceImages(null)}
              />
            </PopupTransition>
          )}
          {clearHistoryPopup && (
            <PopupTransition closing={closingPopups.has('clearHistory')} onExited={() => finishPopupClose('clearHistory')}>
              <ClearHistoryPopup
                count={clearHistoryPopup.count}
                previewImage={clearHistoryPopup.previewImage}
                onConfirm={() => closeClearHistory(true)}
                onClose={() => closeClearHistory(false)}
              />
            </PopupTransition>
          )}
          {deleteNotePopup && (
            <PopupTransition closing={closingPopups.has('deleteNote')} onExited={() => finishPopupClose('deleteNote')}>
              <ConfirmWordPopup
                title={`Delete ${deleteNotePopup.fileName}?`}
                detail={
                  deleteNotePopup.kind === 'pdf'
                    ? 'The file goes to the Recycle Bin.'
                    : 'The file goes to the Recycle Bin, and its marks are removed.'
                }
                word="DELETE"
                dialogLabel={deleteNotePopup.kind === 'pdf' ? 'Delete PDF' : 'Delete note'}
                previewImage={deleteNotePopup.previewImage}
                onConfirm={() => closeDeleteNote(true)}
                onClose={() => closeDeleteNote(false)}
              />
            </PopupTransition>
          )}
          {revertPopup && (
            <PopupTransition closing={closingPopups.has('revert')} onExited={() => finishPopupClose('revert')}>
              <ConfirmWordPopup
                title="Revert annotations?"
                detail="Every highlight, drawing, comment, text box and crop on this page is removed."
                word="REVERT"
                dialogLabel="Revert annotations"
                previewImage={revertPopup.previewImage}
                onConfirm={() => closeRevert(true)}
                onClose={() => closeRevert(false)}
              />
            </PopupTransition>
          )}
          {deleteSecretPopup && (
            <PopupTransition
              closing={closingPopups.has('deleteSecret')}
              onExited={() => finishPopupClose('deleteSecret')}
            >
              <ConfirmWordPopup
                title="Are you sure you want to delete this secret?"
                detail={`“${deleteSecretPopup.name}” is removed from your secrets for good.`}
                word="DELETE"
                dialogLabel="Delete secret"
                previewImage={deleteSecretPopup.previewImage}
                onConfirm={() => closeDeleteSecret(true)}
                onClose={() => closeDeleteSecret(false)}
              />
            </PopupTransition>
          )}
          {focusSearch && (
            <PopupTransition closing={closingPopups.has('focusSearch')} onExited={() => finishPopupClose('focusSearch')}>
              <div className="tab-search__backdrop focus-search__backdrop" onClick={() => closeFocusSearch(false)}>
                {focusSearch.previewImage && (
                  <img className="bookmark-popup__preview" src={focusSearch.previewImage} alt="" aria-hidden="true" />
                )}
                <div className="bookmark-popup__scrim" aria-hidden="true" />
                <div
                  className="focus-search"
                  role="dialog"
                  aria-label="Search or go to an address"
                  onClick={(event) => event.stopPropagation()}
                >
                  {addressBarFor(
                    tabs.find((tab) => tab.id === focusSearch.tabId),
                    {
                      autoFocus: true,
                      onEscape: () => closeFocusSearch(false),
                      afterNavigate: () => closeFocusSearch(true),
                    },
                  )}
                </div>
              </div>
            </PopupTransition>
          )}
          {tabSearch && (
            <PopupTransition closing={closingPopups.has('tabSearch')} onExited={() => finishPopupClose('tabSearch')}>
              <TabSearchPopup
                // Only tabs this window can show: another window's workspace is its own (main refuses the jump too).
                tabs={tabs.filter((tab) => !takenWorkspaceIds.includes(tab.workspaceId))}
                workspaces={workspaces}
                previewImage={tabSearch.previewImage}
                onSelect={(tabId) => closeTabSearch(tabId)}
                onClose={() => closeTabSearch(null)}
              />
            </PopupTransition>
          )}
        </div>
        {/* The page tools, on the right — mirrored from the workspaces on the left, and only those the tab can use. */}
        <ToolsBar
          visible={toolsSidebarVisible}
          focusMode={focusMode}
          absent={isTablePage}
          onToggleVisible={toggleToolsSidebar}
          canAnnotate={browserTab !== null || activeTab?.kind === 'pdf' || activeTab?.kind === 'markdown'}
          // Something to point at: a web page other than home, a PDF or note with its file open, or a terminal (its
          // shell is always there), being edited. Same rule as main's `canEnableTool`.
          canPoint={
            !traceOpen &&
            editing &&
            (activeTab?.kind === 'terminal' ||
            (browserTab !== null && !isHome) ||
              ((activeTab?.kind === 'pdf' || activeTab?.kind === 'markdown') && activeTab.fileName !== null))
          }
          // Marks go on the formatted, read-only note, so editing or raw text locks them too.
          annotationToolsLocked={
            !editing ||
            isHome ||
            traceOpen ||
            ((activeTab?.kind === 'pdf' || activeTab?.kind === 'markdown') && activeTab.fileName === null) ||
            (activeTab?.kind === 'markdown' && (activeTab.mode === 'edit' || activeTab.display === 'raw'))
          }
          showPointerModes={pointerModeTab !== null}
          pointerMode={pointerModeTab?.pointerMode ?? 'select'}
          pointerModesLocked={
            contentState === 'unfocused' ||
            isHome ||
            ((pointerModeTab?.kind === 'pdf' || pointerModeTab?.kind === 'markdown') && pointerModeTab.fileName === null)
          }
          onSetPointerMode={(mode) => {
            if (pointerModeTab) {
              setPointerMode(pointerModeTab.id, mode);
            }
          }}
          showLaserPointer={!isTablePage}
          laserPointerActive={laserPointerActive}
          onToggleLaserPointer={() => setLaserPointer(!laserPointerActive)}
          showPen={!isAppPage}
          penActive={penActive}
          onTogglePen={() => setPen(!penActive)}
          showHighlighter={!isAppPage}
          highlighterActive={highlighterActive}
          onToggleHighlighter={() => setHighlighter(!highlighterActive)}
          showCommentTool={!isAppPage}
          commentToolActive={commentToolActive}
          onToggleCommentTool={() => setCommentTool(!commentToolActive)}
          showTextTool={!isAppPage && activeTab?.kind !== 'markdown'}
          textToolActive={textToolActive}
          onToggleTextTool={() => setTextTool(!textToolActive)}
          showElementSelector={browserTab !== null}
          elementSelectorActive={elementSelectorActive}
          onToggleElementSelector={() => setElementSelector(!elementSelectorActive)}
          showCrop={activeTab?.kind === 'pdf'}
          cropActive={cropActive}
          onToggleCrop={() => setCrop(!cropActive)}
          showRevert={!isAppPage}
          canRevert={canRevert}
          showExport={activeTab?.kind !== 'pdf' && !isTablePage}
          canExport={
            pageSectionLive &&
            activeTabId !== null &&
            !isHome &&
            activeTab?.kind !== 'pdf' &&
            !isTablePage &&
            !(activeTab?.kind === 'markdown' && activeTab.fileName === null)
          }
          canExportDocuments={browserTab !== null && !isHome}
          exportMarkdown={activeTab?.kind === 'markdown'}
          exportTrace={traceOpen}
          fileActions={pageSectionLive ? fileActions : fileActions.map((action) => ({ ...action, disabled: true }))}
          actionSections={noteSections}
          fileActionsTitle={activeTab?.kind === 'browser' ? 'Page' : 'File'}
          onRevertPage={openRevert}
        />
      </div>
    </div>
  );
}
