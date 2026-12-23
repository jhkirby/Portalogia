// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-12

import { ipcMain, type WebContents } from 'electron';
import { z } from 'zod';
import { elementEditSchema, type ElementEdit, type ElementEditStore } from './ElementEditStore';
import type { SharedTabRegistry } from './SharedTabRegistry';

// Hardcoded rather than pulled from `@shared/ipc-contract`, as the other page tools' are: the page side
// (`src/preload/tabElementEdits.ts`) is in a sandboxed preload bundle that can't share a chunk. Keep in sync by hand.
/** Page → main: an element's edits as they now stand (saved), or `{ key, removed: true }` once it has none. */
const ElementEditReport = 'element-edit:report';
/** Main → page: every saved edit for the page just loaded. */
const ElementEditRestore = 'element-edit:restore';
/** Main → page: another tab on the same page changed an element; follow it. */
const ElementEditMirror = 'element-edit:mirror';
/** Main → page: put every element back as the page made it ("Revert Annotations"). */
const ElementEditClear = 'element-edit:clear';
/** Main → page: undo or redo the last edit (Ctrl+Z, Ctrl+Y). */
const ElementEditUndo = 'element-edit:undo';
const ElementEditRedo = 'element-edit:redo';

const reportSchema = z.union([
  elementEditSchema,
  z.object({ key: z.string().min(1).max(2000), removed: z.literal(true) }),
]);

/**
 * Owns the Element Selector's edits for every window's web tabs: saving each one a page reports, giving a fresh load
 * its page's edits back, keeping other tabs on the same page in step, and clearing them for Revert. The page's preload
 * does the DOM work and keeps the undo history; `TabManager` only says when.
 */
export class ElementEditController {
  /**
   * @param registry The shared tabs and views, to find a tab and its page.
   * @param store Where edits are saved, by page address.
   */
  public constructor(
    private readonly registry: SharedTabRegistry,
    private readonly store: ElementEditStore,
  ) {
    ipcMain.on(ElementEditReport, (event, raw: unknown) => {
      const tabId = this.resolveTabId(event.sender);
      const url = tabId ? this.urlFor(tabId) : null;
      const parsed = reportSchema.safeParse(raw);
      if (!tabId || !url || !parsed.success) {
        return;
      }
      if ('removed' in parsed.data) {
        this.store.remove(url, parsed.data.key);
        this.mirror(tabId, url, { key: parsed.data.key, removed: true });
      } else {
        this.store.put(url, parsed.data);
        this.mirror(tabId, url, parsed.data);
      }
    });
  }

  /** Gives a freshly loaded page its saved edits — call on every web tab's `dom-ready`. */
  public restoreFor(tabId: string, url: string): void {
    const edits = this.store.listFor(url);
    const contents = this.contentsFor(tabId);
    if (contents && edits.length > 0) {
      contents.send(ElementEditRestore, { edits });
    }
  }

  /** @returns Whether a page has any element edits — what Revert would take off it. */
  public hasMarksFor(url: string): boolean {
    return this.store.listFor(url).length > 0;
  }

  /** Forgets every edit on a tab's page, and puts its elements (and every other tab's on that page) back. */
  public clearTab(tabId: string): void {
    const url = this.urlFor(tabId);
    if (!url) {
      return;
    }
    this.store.removeAllFor(url);
    for (const [id, state] of this.registry.states) {
      if (state.kind === 'browser' && state.url === url) {
        this.contentsFor(id)?.send(ElementEditClear);
      }
    }
  }

  /** Asks a tab's page to undo its last element edit. */
  public undo(tabId: string): void {
    this.contentsFor(tabId)?.send(ElementEditUndo);
  }

  /** Asks a tab's page to redo the element edit it last undid. */
  public redo(tabId: string): void {
    this.contentsFor(tabId)?.send(ElementEditRedo);
  }

  /** Writes any pending save now — call on quit. */
  public flush(): void {
    this.store.flush();
  }

  /** Passes an edit on to every other tab showing the same page, so two tabs on one page stay in step. */
  private mirror(tabId: string, url: string, payload: ElementEdit | { key: string; removed: true }): void {
    for (const [id, state] of this.registry.states) {
      if (id !== tabId && state.kind === 'browser' && state.url === url) {
        this.contentsFor(id)?.send(ElementEditMirror, payload);
      }
    }
  }

  private contentsFor(tabId: string): WebContents | null {
    const view = this.registry.views.get(tabId);
    return view && !view.webContents.isDestroyed() ? view.webContents : null;
  }

  private urlFor(tabId: string): string | null {
    const state = this.registry.states.get(tabId);
    return state?.kind === 'browser' ? state.url : null;
  }

  private resolveTabId(sender: WebContents): string | undefined {
    for (const [tabId, view] of this.registry.views) {
      if (view.webContents === sender) {
        return tabId;
      }
    }
    return undefined;
  }
}
