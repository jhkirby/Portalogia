// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

import type { BrowserWindow, WebContentsView } from 'electron';
import type { TabState, WorkspaceState } from '@shared/tab-state';
import { LocalPageFolders } from '../protocol/localPages';
import type { TabManager } from './TabManager';

/**
 * The tabs, workspaces, and their native views — the one copy of each,
 * shared by every open window's `TabManager` rather than each owning its
 * own independent set, so every window's sidebar shows the same workspace
 * list. Each window shows a workspace of its own: no two windows show the
 * same one (`workspaceTakenByOtherWindow`), so no tab is ever wanted in two
 * windows at once.
 *
 * What's deliberately *not* here, and stays a plain per-window field on
 * `TabManager` instead: `activeTabId`/`activeWorkspaceId` (which workspace
 * and tab a given window happens to be looking at right now),
 * `splitView`/`focusMode`/`sidebarVisible`/`grabbedTabId` (window-local
 * chrome UI state), and `closedTabs`/`lastActiveTabIdByWorkspace`
 * (per-window memory — which tab Ctrl+Shift+T reopens, or which tab a
 * workspace last showed in *this* window, both reasonably windows having
 * their own answer to).
 */
export class SharedTabRegistry {
  public readonly workspaces = new Map<string, WorkspaceState>();
  public readonly states = new Map<string, TabState>();
  public readonly views = new Map<string, WebContentsView>();
  /**
   * Which `TabManager` (i.e. window) currently has a given tab visually
   * mounted — the active tab, or a split view's secondary pane. Absent for
   * a background tab nobody's currently showing. A tab's close button, or a
   * drag of it onto a workspace, can come from another window's sidebar or
   * tab search, so this is what lets `closeTab`/`moveTabToWorkspace` unmount
   * it from wherever it actually is rather than assuming "this" window.
   */
  public readonly mountOwners = new Map<string, TabManager>();
  /**
   * Each tab's own zoom, as a whole percent (25–200, 100 = native size),
   * keyed by tab id. A property of the tab itself — like `states` — not of
   * whichever window happens to be showing it, so it lives here rather
   * than per-`TabManager`. Absent means never zoomed (100%). See
   * `TabManager.applyZoom` for why this is tracked here at all instead of
   * just reading a `WebContentsView`'s own `webContents.zoomLevel`: it's
   * now pushed to the view's own frame-local zoom (`webFrame.setZoomLevel`
   * via its preload) rather than set through `contents.zoomLevel`, which
   * doesn't persist across a browser tab's own navigations on its own the
   * way the per-origin `contents.zoomLevel` used to.
   */
  public readonly zoomPercentByTabId = new Map<string, number>();
  /** The folders of the pages opened from the computer, by the random id each is served under — every window's. */
  public readonly localPages = new LocalPageFolders();

  /** The workspace each window shows, or `null` before it has picked one (a window still opening). */
  private readonly claimProviders = new Map<BrowserWindow, () => string | null>();
  private readonly listeners = new Set<() => void>();
  private readonly workspaceRemovedListeners = new Set<(workspaceId: string) => void>();
  private readonly selectionProviders = new Set<() => readonly string[]>();

  /**
   * Registers a window as one this registry's shared data is visible to.
   * @param window The window to track, so `workspaceTakenByOtherWindow` can tell it from the others.
   * @param onSharedChange Called after any change to this registry's data
   *   from *any* window — including this one's own — so every window can
   *   push its own fresh `BrowserState` (shared data plus its own
   *   window-local fields) to its own renderer.
   * @param onWorkspaceRemoved Called when any window deletes a workspace.
   * @param getSelectedTabIds The window's multi-selected tabs (`selectionContainingTab`).
   * @param getClaimedWorkspaceId The workspace the window shows, or `null` before it has picked one.
   * @returns A function that unregisters `window`/`onSharedChange` — call
   *   it when the window closes. It tells the other windows, whose
   *   `takenWorkspaceIds` just lost this window's workspace.
   */
  public registerWindow(
    window: BrowserWindow,
    onSharedChange: () => void,
    onWorkspaceRemoved: (workspaceId: string) => void,
    getSelectedTabIds: () => readonly string[],
    getClaimedWorkspaceId: () => string | null,
  ): () => void {
    this.claimProviders.set(window, getClaimedWorkspaceId);
    this.listeners.add(onSharedChange);
    this.workspaceRemovedListeners.add(onWorkspaceRemoved);
    this.selectionProviders.add(getSelectedTabIds);
    return () => {
      this.claimProviders.delete(window);
      this.listeners.delete(onSharedChange);
      this.workspaceRemovedListeners.delete(onWorkspaceRemoved);
      this.selectionProviders.delete(getSelectedTabIds);
      // The window's workspace is free now: the others hear of it (their "Open new window", the sidebar).
      this.notifyAll();
    };
  }

  /**
   * The multi-selection of tabs (two or more) that includes `tabId`, in any
   * window — a drag that started in one window is dropped in another, whose
   * own handlers only learn the dragged tab's id, so the whole selection has
   * to be looked up here rather than carried through the drop.
   * @returns The selected ids (active tab included), or `null` if `tabId` isn't part of a multi-selection.
   */
  public selectionContainingTab(tabId: string): readonly string[] | null {
    for (const provider of this.selectionProviders) {
      const selection = provider();
      if (selection.length > 1 && selection.includes(tabId)) {
        return selection;
      }
    }
    return null;
  }

  /**
   * Whether a window other than `window` shows a workspace. Such a workspace can't be switched to (or have one of its
   * tabs activated) from `window`: its tabs are on show there.
   * @param workspaceId The workspace.
   * @param window The window asking.
   */
  public workspaceTakenByOtherWindow(workspaceId: string, window: BrowserWindow): boolean {
    for (const [other, claimed] of this.claimProviders) {
      if (other !== window && claimed() === workspaceId) {
        return true;
      }
    }
    return false;
  }

  /**
   * The workspaces no window shows, in sidebar order — where a new window can open.
   * @returns Their ids.
   */
  public freeWorkspaceIds(): string[] {
    const claimed = new Set(Array.from(this.claimProviders.values(), (provider) => provider()));
    return Array.from(this.workspaces.keys()).filter((id) => !claimed.has(id));
  }

  /** Tells every window a workspace was deleted, so any showing it can fall back to another. */
  public notifyWorkspaceRemoved(workspaceId: string): void {
    for (const listener of Array.from(this.workspaceRemovedListeners)) {
      listener(workspaceId);
    }
  }

  /** Notifies every registered window that shared tab/workspace data changed, so each re-pushes its own full state. */
  public notifyAll(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
