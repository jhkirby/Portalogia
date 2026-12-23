// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { contextBridge, ipcRenderer } from 'electron';
import {
  IpcChannel,
  type AdBlockState,
  type AudioStatus,
  type BluetoothStatus,
  type ColorPickerColorChangedPayload,
  type ContentSnapshotMessage,
  type UnfocusCoverMessage,
  type IpcResult,
  type PortalogiaApi,
  type PageStats,
  type SecretDeleteRequest,
  type WeatherState,
  type WifiStatus,
  type WindowState,
} from '@shared/ipc-contract';
import type { Settings } from '@shared/settings';
import type { BrowserState } from '@shared/tab-state';

/**
 * Invokes a channel and returns its `IpcResult` unchanged — the renderer
 * decides how to react to a failure.
 * @param channel Channel to invoke.
 * @param payload Request payload matching that channel's schema.
 * @returns The main process's `IpcResult`.
 */
function invoke<T>(channel: string, payload?: unknown): Promise<IpcResult<T>> {
  return ipcRenderer.invoke(channel, payload) as Promise<IpcResult<T>>;
}

const api: PortalogiaApi = {
  createTab: (url) => invoke(IpcChannel.TabsCreate, { url }),
  closeTab: (id) => invoke(IpcChannel.TabsClose, { id }),
  duplicateTab: (id) => invoke(IpcChannel.TabsDuplicate, { id }),
  copyTabAddress: (id) => invoke(IpcChannel.TabsCopyAddress, { id }),
  saveQrCode: (id) => ipcRenderer.send(IpcChannel.TabsSaveQrCode, { id }),
  activateTab: (id) => invoke(IpcChannel.TabsActivate, { id }),
  toggleTabSelection: (id) => invoke(IpcChannel.TabsToggleSelect, { id }),
  selectTabRange: (id) => invoke(IpcChannel.TabsSelectRange, { id }),
  moveTab: (id, beforeId) => invoke(IpcChannel.TabsMove, { id, beforeId }),
  moveTabToWorkspace: (id, workspaceId) => invoke(IpcChannel.TabsMoveToWorkspace, { id, workspaceId }),
  navigate: (id, url) => invoke(IpcChannel.TabsNavigate, { id, url }),
  goBack: (id) => invoke(IpcChannel.TabsGoBack, { id }),
  goForward: (id) => invoke(IpcChannel.TabsGoForward, { id }),
  reload: (id) => invoke(IpcChannel.TabsReload, { id }),
  stop: (id) => invoke(IpcChannel.TabsStop, { id }),
  toggleTrace: (id) => invoke(IpcChannel.TraceToggle, { id }),
  toggleAddressMode: (id) => invoke(IpcChannel.TabsToggleAddressMode, { id }),
  setSearchEngine: (engine) => invoke(IpcChannel.SearchSetEngine, { engine }),
  getState: () => invoke(IpcChannel.TabsGetState),
  onStateChanged: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, state: BrowserState): void => {
      listener(state);
    };
    ipcRenderer.on(IpcChannel.TabsStateChanged, handler);
    return () => ipcRenderer.removeListener(IpcChannel.TabsStateChanged, handler);
  },

  exportToPdf: (id) => invoke(IpcChannel.TabsExportPdf, { id }),

  createTerminalTab: () => invoke(IpcChannel.TabsCreateTerminal),
  createPdfTab: () => invoke(IpcChannel.TabsCreatePdf),
  createHistoryTab: () => invoke(IpcChannel.TabsCreateHistory),
  createBookmarksTab: () => invoke(IpcChannel.TabsCreateBookmarks),
  setBookmarksQuery: (id, query) => ipcRenderer.send(IpcChannel.BookmarksSetQuery, { id, query }),
  setBookmarksMode: (id, mode) => ipcRenderer.send(IpcChannel.BookmarksSetMode, { id, mode }),
  createSecretsTab: () => invoke(IpcChannel.TabsCreateSecrets),
  setSecretsQuery: (id, query) => ipcRenderer.send(IpcChannel.SecretsSetQuery, { id, query }),
  setSecretsMode: (id, mode) => ipcRenderer.send(IpcChannel.SecretsSetMode, { id, mode }),
  addSecretRow: (id) => ipcRenderer.send(IpcChannel.SecretsAddRow, { id }),
  setFind: (enabled) => invoke(IpcChannel.FindSet, { enabled }),
  setHistoryQuery: (id, query) => ipcRenderer.send(IpcChannel.HistorySetQuery, { id, query }),
  setHistoryRange: (id, range) => ipcRenderer.send(IpcChannel.HistorySetRange, { id, range }),
  clearHistory: (range) => invoke(IpcChannel.HistoryClear, range),
  countHistory: (range) => ipcRenderer.invoke(IpcChannel.HistoryCount, range),
  onHistoryChanged: (listener) => {
    const handler = (): void => listener();
    ipcRenderer.on(IpcChannel.HistoryChanged, handler);
    return () => ipcRenderer.removeListener(IpcChannel.HistoryChanged, handler);
  },
  searchHistory: (type, query) => invoke(IpcChannel.HistorySearch, { type, query }),
  recentSearches: (query) => invoke(IpcChannel.RecentSearches, { query }),
  openPdfPath: (id, path) => ipcRenderer.send(IpcChannel.PdfOpenPath, { id, path }),
  openPdfFile: (id) => invoke(IpcChannel.PdfOpenFile, { id }),
  renamePdfFile: (id, name) => invoke(IpcChannel.PdfRename, { id, name }),
  goToPdfPage: (id, page) => invoke(IpcChannel.PdfGoToPage, { id, page }),
  setPointerMode: (id, mode) => invoke(IpcChannel.TabsSetPointerMode, { id, mode }),
  setAutofill: (id, autofill) => invoke(IpcChannel.TabsSetAutofill, { id, autofill }),
  setLocalNetwork: (id, allowed) => invoke(IpcChannel.TabsSetLocalNetwork, { id, allowed }),
  createMarkdownTab: () => invoke(IpcChannel.TabsCreateMarkdown),
  openMarkdownFile: (id) => invoke(IpcChannel.MarkdownOpenFile, { id }),
  openLocalPage: (id) => invoke(IpcChannel.TabsOpenLocalPage, { id }),
  newMarkdownFile: (id) => invoke(IpcChannel.MarkdownNewFile, { id }),
  closeMarkdownFile: (id) => invoke(IpcChannel.MarkdownCloseFile, { id }),
  deleteMarkdownFile: (id) => invoke(IpcChannel.MarkdownDeleteFile, { id }),
  renameMarkdownFile: (id, name) => invoke(IpcChannel.MarkdownRename, { id, name }),
  setMarkdownMode: (id, mode) => invoke(IpcChannel.MarkdownSetMode, { id, mode }),
  setMarkdownDisplay: (id, display) => invoke(IpcChannel.MarkdownSetDisplay, { id, display }),
  setMarkdownContentWidth: (id, percent) => invoke(IpcChannel.MarkdownSetContentWidth, { id, percent }),
  navigateMarkdownHistory: (id, direction) => invoke(IpcChannel.MarkdownNavigateHistory, { id, direction }),
  formatMarkdown: (id, action) => invoke(IpcChannel.MarkdownApplyFormat, { id, action }),
  exportMarkdown: (id, format) => invoke(IpcChannel.MarkdownExport, { id, format }),
  openMarkdownBookmark: (id, bookmarkId) => ipcRenderer.send(IpcChannel.MarkdownOpenBookmark, { id, bookmarkId }),
  openMarkdownPath: (id, path) => ipcRenderer.send(IpcChannel.MarkdownOpenPath, { id, path }),
  revertPage: (id) => invoke(IpcChannel.TabsRevertPage, { id }),
  deleteSecret: (id, secretId) => invoke(IpcChannel.TabsDeleteSecret, { id, secretId }),

  createWorkspace: (name) => invoke(IpcChannel.WorkspacesCreate, { name }),
  createWorkspaceWithTab: (tabId) => invoke(IpcChannel.WorkspacesCreateWithTab, { tabId }),
  switchWorkspace: (id) => invoke(IpcChannel.WorkspacesSwitch, { id }),
  toggleWorkspaceSelection: (id) => invoke(IpcChannel.WorkspacesToggleSelect, { id }),
  selectWorkspaceRange: (id) => invoke(IpcChannel.WorkspacesSelectRange, { id }),
  renameWorkspace: (id, name) => invoke(IpcChannel.WorkspacesRename, { id, name }),
  moveWorkspace: (id, beforeId) => invoke(IpcChannel.WorkspacesMove, { id, beforeId }),
  updateWorkspace: (id, update) => invoke(IpcChannel.WorkspacesUpdate, { id, ...update }),
  removeWorkspace: (id) => invoke(IpcChannel.WorkspacesRemove, { id }),
  saveWorkspaceImage: (workspaceId) => invoke(IpcChannel.WorkspaceImagesSave, { id: workspaceId }),
  openWorkspaceImage: (id) => invoke(IpcChannel.WorkspaceImagesOpen, { id }),
  removeWorkspaceImage: (id) => invoke(IpcChannel.WorkspaceImagesRemove, { id }),
  renameWorkspaceImage: (id, name) => invoke(IpcChannel.WorkspaceImagesRename, { id, name }),
  openNewWindow: () => ipcRenderer.send(IpcChannel.WindowOpenNew),

  addBookmark: (title, url) => invoke(IpcChannel.BookmarksAdd, { title, url }),
  removeBookmark: (id) => invoke(IpcChannel.BookmarksRemove, { id }),
  toggleBookmark: (id) => invoke(IpcChannel.BookmarksToggle, { id }),
  addPdfBookmark: (id, name) => invoke(IpcChannel.BookmarksAddPdf, { id, name }),
  openPdfBookmark: (id, bookmarkId) => ipcRenderer.send(IpcChannel.PdfOpenBookmark, { id, bookmarkId }),
  addMarkdownBookmark: (id, name) => invoke(IpcChannel.BookmarksAddMarkdown, { id, name }),
  beginTabPreview: (id) => invoke(IpcChannel.TabsBeginTabPreview, { id }),
  endTabPreview: (id) => invoke(IpcChannel.TabsEndTabPreview, { id }),
  syncAddressSuggestions: (payload) => ipcRenderer.send(IpcChannel.AddressSuggestionsSync, payload),
  onAddressSuggestionSelected: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, index: number): void => listener(index);
    ipcRenderer.on(IpcChannel.AddressSuggestionsSelect, handler);
    return () => ipcRenderer.removeListener(IpcChannel.AddressSuggestionsSelect, handler);
  },
  syncTooltip: (payload) => ipcRenderer.send(IpcChannel.TooltipSync, payload),

  syncExportMenu: (payload) => ipcRenderer.send(IpcChannel.ExportMenuSync, payload),
  syncNewTabMenu: (payload) => ipcRenderer.send(IpcChannel.NewTabMenuSync, payload),
  onNewTabMenuCloseRequested: (listener) => {
    const handler = (): void => listener();
    ipcRenderer.on(IpcChannel.NewTabMenuCloseRequested, handler);
    return () => ipcRenderer.removeListener(IpcChannel.NewTabMenuCloseRequested, handler);
  },
  onSecretDeleteRequested: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, request: SecretDeleteRequest): void => listener(request);
    ipcRenderer.on(IpcChannel.TabsSecretDeleteRequested, handler);
    return () => ipcRenderer.removeListener(IpcChannel.TabsSecretDeleteRequested, handler);
  },
  onRevertRequested: (listener) => {
    const handler = (): void => listener();
    ipcRenderer.on(IpcChannel.TabsRevertRequested, handler);
    return () => ipcRenderer.removeListener(IpcChannel.TabsRevertRequested, handler);
  },
  onExportMenuCloseRequested: (listener) => {
    const handler = (): void => listener();
    ipcRenderer.on(IpcChannel.ExportMenuCloseRequested, handler);
    return () => ipcRenderer.removeListener(IpcChannel.ExportMenuCloseRequested, handler);
  },
  syncColorPicker: (payload) => ipcRenderer.send(IpcChannel.ColorPickerSync, payload),
  onColorPickerColorChanged: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: ColorPickerColorChangedPayload): void =>
      listener(payload);
    ipcRenderer.on(IpcChannel.ColorPickerColorChanged, handler);
    return () => ipcRenderer.removeListener(IpcChannel.ColorPickerColorChanged, handler);
  },
  onColorPickerCloseRequested: (listener) => {
    const handler = (): void => listener();
    ipcRenderer.on(IpcChannel.ColorPickerCloseRequested, handler);
    return () => ipcRenderer.removeListener(IpcChannel.ColorPickerCloseRequested, handler);
  },

  enterSplitView: (secondaryId) => invoke(IpcChannel.SplitEnter, { secondaryId }),
  exitSplitView: () => invoke(IpcChannel.SplitExit),

  toggleSidebar: () => invoke(IpcChannel.SidebarToggle),
  toggleToolsSidebar: () => invoke(IpcChannel.ToolsSidebarToggle),
  toggleSplitScreen: () => invoke(IpcChannel.SplitToggle),
  swapSplitSides: () => invoke(IpcChannel.SplitSwap),
  focusContent: () => invoke(IpcChannel.TabsFocusContent),
  setContentState: (state, source) => invoke(IpcChannel.TabsSetContentState, { state, source }),

  setFocusMode: (enabled) => invoke(IpcChannel.FocusModeSet, { enabled }),
  setLaserPointer: (enabled) => invoke(IpcChannel.LaserPointerSet, { enabled }),
  setHighlighter: (enabled) => invoke(IpcChannel.HighlighterSet, { enabled }),
  setCommentTool: (enabled) => invoke(IpcChannel.CommentToolSet, { enabled }),
  setTextTool: (enabled) => invoke(IpcChannel.TextToolSet, { enabled }),
  setPen: (enabled) => invoke(IpcChannel.PenSet, { enabled }),
  setCrop: (enabled) => invoke(IpcChannel.CropSet, { enabled }),
  setElementSelector: (enabled) => invoke(IpcChannel.ElementSelectorSet, { enabled }),
  closePdfFile: (id) => invoke(IpcChannel.PdfCloseFile, { id }),
  deletePdfFile: (id) => invoke(IpcChannel.PdfDeleteFile, { id }),
  exportPdfFile: (id) => invoke(IpcChannel.PdfExport, { id }),

  zoomIn: () => invoke(IpcChannel.ZoomIn),
  zoomOut: () => invoke(IpcChannel.ZoomOut),
  resetZoom: () => invoke(IpcChannel.ZoomReset),
  setZoom: (percent, tabId) => invoke(IpcChannel.ZoomSet, tabId === undefined ? { percent } : { percent, tabId }),

  onEditWorkspace: (listener) => {
    const handler = (): void => listener();
    ipcRenderer.on(IpcChannel.UiEditWorkspace, handler);
    return () => ipcRenderer.removeListener(IpcChannel.UiEditWorkspace, handler);
  },

  onOpenWorkspaceImages: (listener) => {
    const handler = (): void => listener();
    ipcRenderer.on(IpcChannel.UiOpenWorkspaceImages, handler);
    return () => ipcRenderer.removeListener(IpcChannel.UiOpenWorkspaceImages, handler);
  },
  onContentSnapshot: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, message: ContentSnapshotMessage): void => listener(message);
    ipcRenderer.on(IpcChannel.UiContentSnapshot, handler);
    return () => ipcRenderer.removeListener(IpcChannel.UiContentSnapshot, handler);
  },
  reportContentSnapshotShown: (id) => ipcRenderer.send(IpcChannel.ContentSnapshotShown, { id }),
  onUnfocusCover: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, message: UnfocusCoverMessage): void => listener(message);
    ipcRenderer.on(IpcChannel.UiUnfocusCover, handler);
    return () => ipcRenderer.removeListener(IpcChannel.UiUnfocusCover, handler);
  },
  reportUnfocusCoverShown: (id) => ipcRenderer.send(IpcChannel.UnfocusCoverShown, { id }),
  onOpenTabSearch: (listener) => {
    const handler = (): void => listener();
    ipcRenderer.on(IpcChannel.UiOpenTabSearch, handler);
    return () => ipcRenderer.removeListener(IpcChannel.UiOpenTabSearch, handler);
  },

  onBookmarkShortcut: (listener) => {
    const handler = (): void => listener();
    ipcRenderer.on(IpcChannel.UiBookmarkShortcut, handler);
    return () => ipcRenderer.removeListener(IpcChannel.UiBookmarkShortcut, handler);
  },
  onOpenBookmarkPopup: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: unknown): void => {
      const request = payload as { tabId?: unknown; title?: unknown; url?: unknown } | null;
      if (request && typeof request.tabId === 'string' && typeof request.title === 'string' && typeof request.url === 'string') {
        listener({ tabId: request.tabId, title: request.title, url: request.url });
      }
    };
    ipcRenderer.on(IpcChannel.UiOpenBookmarkPopup, handler);
    return () => ipcRenderer.removeListener(IpcChannel.UiOpenBookmarkPopup, handler);
  },
  onFocusAddressBar: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, payload?: { clear?: boolean }): void => listener(payload?.clear === true);
    ipcRenderer.on(IpcChannel.UiFocusAddressBar, handler);
    return () => ipcRenderer.removeListener(IpcChannel.UiFocusAddressBar, handler);
  },
  onContentPointer: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, tabId: unknown): void => listener(typeof tabId === 'string' ? tabId : null);
    ipcRenderer.on(IpcChannel.UiContentPointer, handler);
    return () => ipcRenderer.removeListener(IpcChannel.UiContentPointer, handler);
  },
  onTitlebarPointer: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, inside: unknown): void => listener(inside === true);
    ipcRenderer.on(IpcChannel.UiTitlebarPointer, handler);
    return () => ipcRenderer.removeListener(IpcChannel.UiTitlebarPointer, handler);
  },
  onTitlebarPointerPosition: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, point: unknown): void => {
      const { x, y } = (point ?? {}) as { x?: unknown; y?: unknown };
      if (typeof x === 'number' && typeof y === 'number') {
        listener({ x, y });
      }
    };
    ipcRenderer.on(IpcChannel.UiTitlebarPointerPosition, handler);
    return () => ipcRenderer.removeListener(IpcChannel.UiTitlebarPointerPosition, handler);
  },
  onFocusZoom: (listener) => {
    const handler = (): void => listener();
    ipcRenderer.on(IpcChannel.UiFocusZoom, handler);
    return () => ipcRenderer.removeListener(IpcChannel.UiFocusZoom, handler);
  },
  onToggleTheme: (listener) => {
    const handler = (): void => listener();
    ipcRenderer.on(IpcChannel.UiToggleTheme, handler);
    return () => ipcRenderer.removeListener(IpcChannel.UiToggleTheme, handler);
  },
  setNativeTheme: (theme) => ipcRenderer.send(IpcChannel.ThemeSet, { theme }),
  prepareThemeFade: async () => {
    await ipcRenderer.invoke(IpcChannel.ThemePrepareFade);
  },
  getSettings: () => ipcRenderer.invoke(IpcChannel.SettingsGet),
  setSettings: (category, patch) => ipcRenderer.invoke(IpcChannel.SettingsSet, { category, patch }),
  resetSettings: (target) => ipcRenderer.invoke(IpcChannel.SettingsReset, { target }),
  markSettingsMigrated: () => ipcRenderer.send(IpcChannel.SettingsMigrated),
  changePassword: (current, next) => ipcRenderer.invoke(IpcChannel.SettingsChangePassword, { current, next }),
  resetCodeApprovals: () => ipcRenderer.send(IpcChannel.SettingsResetCodeApprovals),
  getAboutInfo: () => ipcRenderer.invoke(IpcChannel.SettingsAbout),
  getSpellcheckLanguages: () => ipcRenderer.invoke(IpcChannel.SettingsSpellcheckLanguages),
  pickFolder: () => ipcRenderer.invoke(IpcChannel.SettingsPickFolder),
  openLicences: () => ipcRenderer.send(IpcChannel.SettingsOpenLicences),
  exportSettings: () => ipcRenderer.invoke(IpcChannel.SettingsExport),
  importSettings: () => ipcRenderer.invoke(IpcChannel.SettingsImport),
  onSettingsChanged: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, settings: Settings): void => listener(settings);
    ipcRenderer.on(IpcChannel.SettingsChanged, handler);
    return () => ipcRenderer.removeListener(IpcChannel.SettingsChanged, handler);
  },
  getAdBlockState: () => ipcRenderer.invoke(IpcChannel.AdBlockGetState),
  onAdBlockState: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, state: AdBlockState): void => listener(state);
    ipcRenderer.on(IpcChannel.AdBlockState, handler);
    return () => ipcRenderer.removeListener(IpcChannel.AdBlockState, handler);
  },
  setAdBlockEnabled: (enabled) => ipcRenderer.send(IpcChannel.AdBlockSetEnabled, { enabled }),
  setAdBlockSiteAllowed: (host, allowed) => ipcRenderer.send(IpcChannel.AdBlockSetSiteAllowed, { host, allowed }),
  setAccentColor: (rgb) => ipcRenderer.send(IpcChannel.AccentColorSet, rgb),

  minimizeWindow: () => ipcRenderer.send(IpcChannel.WindowMinimize),
  lockApp: () => ipcRenderer.send(IpcChannel.AppLock),
  toggleMaximizeWindow: () => ipcRenderer.send(IpcChannel.WindowToggleMaximize),
  closeWindow: () => ipcRenderer.send(IpcChannel.WindowClose),
  getWindowState: () => ipcRenderer.invoke(IpcChannel.WindowGetState),
  onWindowStateChanged: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, state: WindowState): void => {
      listener(state);
    };
    ipcRenderer.on(IpcChannel.WindowStateChanged, handler);
    return () => ipcRenderer.removeListener(IpcChannel.WindowStateChanged, handler);
  },
  onPageStats: (listener) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      payload: { tabId: string; stats: PageStats | null; items: readonly string[] | null },
    ): void => {
      listener(payload.tabId, payload.stats, payload.items);
    };
    ipcRenderer.on(IpcChannel.PageStatsChanged, handler);
    return () => ipcRenderer.removeListener(IpcChannel.PageStatsChanged, handler);
  },
  getWifiStatus: () => ipcRenderer.invoke(IpcChannel.StatusWifiGet),
  getBatteryPresent: () => ipcRenderer.invoke(IpcChannel.StatusBatteryPresentGet),
  onWifiStatusChanged: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, status: WifiStatus): void => {
      listener(status);
    };
    ipcRenderer.on(IpcChannel.StatusWifiChanged, handler);
    return () => ipcRenderer.removeListener(IpcChannel.StatusWifiChanged, handler);
  },
  getAudioStatus: () => ipcRenderer.invoke(IpcChannel.StatusAudioGet),
  onAudioStatusChanged: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, status: AudioStatus): void => {
      listener(status);
    };
    ipcRenderer.on(IpcChannel.StatusAudioChanged, handler);
    return () => ipcRenderer.removeListener(IpcChannel.StatusAudioChanged, handler);
  },
  getBluetoothStatus: () => ipcRenderer.invoke(IpcChannel.StatusBluetoothGet),
  onBluetoothStatusChanged: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, status: BluetoothStatus): void => {
      listener(status);
    };
    ipcRenderer.on(IpcChannel.StatusBluetoothChanged, handler);
    return () => ipcRenderer.removeListener(IpcChannel.StatusBluetoothChanged, handler);
  },
  getWeather: () => ipcRenderer.invoke(IpcChannel.StatusWeatherGet),
  onWeatherChanged: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, state: WeatherState): void => {
      listener(state);
    };
    ipcRenderer.on(IpcChannel.StatusWeatherChanged, handler);
    return () => ipcRenderer.removeListener(IpcChannel.StatusWeatherChanged, handler);
  },
};

contextBridge.exposeInMainWorld('portalogia', api satisfies PortalogiaApi);

// A copy or cut in the chrome (the address bar…): main reads what went on the clipboard and says how much in return,
// kept on `<html>` for the stat bar's "Copied N bytes" (`CopiedNotice`) — the same as a note's, PDF's or terminal's
// page does for its own.
const reportCopy = (): void => ipcRenderer.send(IpcChannel.TabPageCopied);
window.addEventListener('copy', reportCopy, true);
window.addEventListener('cut', reportCopy, true);
ipcRenderer.on(IpcChannel.TabCopied, (_event, bytes: unknown) => {
  if (typeof bytes === 'number' && Number.isFinite(bytes) && bytes > 0) {
    document.documentElement.dataset.copiedBytes = String(Math.round(bytes));
    window.dispatchEvent(new Event('portalogia-copied'));
  }
});

// Tells main whether the keyboard is in something you type into, so a shortcut that is also an editing key
// (Ctrl+Left/Right jumping a word) can leave the caret alone instead of switching tabs. A `contenteditable`
// region is reported as 'rich': a web page's rich editor gives Ctrl+B/I/U meanings of its own. Repeated in each
// preload that needs it: two entries can't share a module (see the note on `tabZoom.ts`'s imports).
const EditableFocus = 'ui:editable-focus';
const NON_TEXT_INPUT_TYPES = new Set(['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit']);
function isEditableElement(element: Element | null): element is HTMLElement {
  return (
    element instanceof HTMLTextAreaElement ||
    (element instanceof HTMLInputElement && !NON_TEXT_INPUT_TYPES.has(element.type)) ||
    (element instanceof HTMLElement && element.isContentEditable)
  );
}
let editableReported: 'plain' | 'rich' | false = false;
function reportEditableFocus(): void {
  const element = document.activeElement;
  const editable = !isEditableElement(element) ? false : element.isContentEditable ? 'rich' : 'plain';
  if (editable !== editableReported) {
    editableReported = editable;
    ipcRenderer.send(EditableFocus, editable);
  }
}
window.addEventListener('focusin', reportEditableFocus, true);
// `focusout` fires before the next element has focus, so look once focus has settled.
window.addEventListener('focusout', () => setTimeout(reportEditableFocus, 0), true);

// Escape takes the caret out of a text box, so the shortcuts that stand aside while one has it work again. Decided
// once the page's own handlers have had the key: one that used Escape itself (closing a suggestion list or a popup)
// called `preventDefault`, and then the caret stays for the next press.
window.addEventListener(
  'keydown',
  (event) => {
    if (event.key !== 'Escape' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.isComposing) {
      return;
    }
    const element = document.activeElement;
    if (!isEditableElement(element)) {
      return;
    }
    setTimeout(() => {
      if (!event.defaultPrevented && document.activeElement === element) {
        element.blur();
      }
    }, 0);
  },
  true,
);
