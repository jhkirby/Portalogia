// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, clipboard, dialog, WebContentsView, type WebContents } from 'electron';
import { CONTENT_FRAME_BORDER_PX, CONTENT_FRAME_RADIUS_PX } from '@shared/constants';
import { IpcChannel } from '@shared/ipc-contract';
import type { TooltipSyncPayload } from '@shared/ipc-contract';
import { traceHostRequestSchema, tooltipSyncRequestSchema } from '@shared/ipc-schemas';
import type { SiteTraceService } from './SiteTraceService';

/** A rectangle in window coordinates, the same space `WebContentsView.setBounds` uses. */
interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** What the overlay needs from its window's `TabManager`. */
export interface TraceOverlayDeps {
  /** Opens a page in a new tab (a host's site, from its Open button). */
  readonly openUrl: (url: string) => void;
  /** The view closed itself (✕, Escape, Ctrl+Alt+T inside it): the tab's state should say so. */
  readonly onClosed: (tabId: string) => void;
  /** Shows or hides a tooltip in window coordinates (the window's `TooltipOverlay`). */
  readonly syncTooltip: (payload: TooltipSyncPayload) => void;
}

/**
 * The trace view, as its own `WebContentsView` (`trace.html`) laid over one browser tab's page. A tab's view always
 * paints above chrome HTML, so a view that covers the page has to be a view of its own stacked above it, the same
 * reason `FindOverlay` and `ExportMenuOverlay` are. The page underneath keeps running and is left untouched; closing
 * the view shows it again exactly as it was.
 *
 * One per window, made on first use. It belongs to one tab at a time (`tabId`); `TabManager` lays it over that tab's
 * view while the tab is on screen and takes it off when it isn't. The page's requests come in on this view's own
 * `ipc`, so no other page can send them, and each acts only on the tab it's bound to.
 */
export class TraceOverlay {
  private view: WebContentsView | null = null;
  private boundTabId: string | null = null;
  private isMounted = false;
  private lastBounds: Rect | null = null;

  public constructor(
    private readonly window: BrowserWindow,
    private readonly service: SiteTraceService,
    private readonly deps: TraceOverlayDeps,
  ) {}

  /** The tab the view is open over, or `null` when closed. */
  public get tabId(): string | null {
    return this.boundTabId;
  }

  /** The view's own page, while it exists. */
  public get contents(): WebContents | null {
    return this.view?.webContents ?? null;
  }

  /**
   * Opens the view over a tab (closing it from any other tab first). It goes on screen at the next `layout`.
   * @param tabId The tab.
   * @param tabContents The tab's page.
   */
  public open(tabId: string, tabContents: WebContents): void {
    if (this.boundTabId === tabId) {
      return;
    }
    if (this.boundTabId !== null) {
      this.close();
    }
    const view = this.ensureView();
    this.boundTabId = tabId;
    this.service.bind(tabId, tabContents, view.webContents, {
      close: () => this.close(),
      openUrl: (url) => this.deps.openUrl(url),
      copyText: (text) => clipboard.writeText(text),
      saveText: async (defaultName, text) => {
        const result = await dialog.showSaveDialog(this.window, {
          title: 'Save trace',
          defaultPath: defaultName,
          filters: [{ name: 'JSON', extensions: ['json'] }],
        });
        if (!result.canceled && result.filePath) {
          await writeFile(result.filePath, text, 'utf8');
        }
      },
      savePdf: async (defaultName, html) => {
        const result = await dialog.showSaveDialog(this.window, {
          title: 'Export trace to PDF',
          defaultPath: defaultName,
          filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
        });
        if (!result.canceled && result.filePath) {
          await writeFile(result.filePath, await printHtmlToPdf(html));
        }
      },
    });
  }

  /** Closes the view: off the window, its trace stopped, its tab told. */
  public close(): void {
    const tabId = this.boundTabId;
    if (tabId === null) {
      return;
    }
    this.boundTabId = null;
    this.service.unbind(tabId);
    this.unmount();
    this.deps.onClosed(tabId);
  }

  /**
   * Puts the view over its tab's page, or takes it off while that tab isn't on screen (it stays open for when it is).
   * @param bounds The tab's view's bounds, or `null` when the tab isn't mounted.
   */
  public layout(bounds: Rect | null): void {
    if (!this.view || this.boundTabId === null || bounds === null || bounds.width <= 0 || bounds.height <= 0) {
      this.unmount();
      return;
    }
    if (!this.isMounted) {
      // No index: on top of the stack, above every tab view (those go in at index 0).
      this.window.contentView.addChildView(this.view);
      this.isMounted = true;
      this.lastBounds = null;
    }
    if (
      !this.lastBounds ||
      this.lastBounds.x !== bounds.x ||
      this.lastBounds.y !== bounds.y ||
      this.lastBounds.width !== bounds.width ||
      this.lastBounds.height !== bounds.height
    ) {
      this.view.setBounds(bounds);
      this.lastBounds = bounds;
    }
  }

  /** Gives the view the keyboard, so Escape reaches it. */
  public focus(): void {
    if (this.isMounted) {
      this.view?.webContents.focus();
    }
  }

  /**
   * The window is closing. Lets go of the tab and the view without touching the window or the tab's state (which
   * may already be on their way out): a throw here would stop the rest of the window's teardown.
   */
  public dispose(): void {
    const tabId = this.boundTabId;
    this.boundTabId = null;
    if (tabId !== null) {
      this.service.unbind(tabId);
    }
    if (this.isMounted && this.view && !this.window.isDestroyed()) {
      try {
        this.window.contentView.removeChildView(this.view);
      } catch {
        // The window's views are already gone.
      }
    }
    this.isMounted = false;
    if (this.view && !this.view.webContents.isDestroyed()) {
      this.view.webContents.close();
    }
    this.view = null;
  }

  private unmount(): void {
    // A tooltip from the view mustn't outlive it on screen.
    if (this.isMounted && !this.window.isDestroyed()) {
      this.deps.syncTooltip({ visible: false, text: '', rect: null });
    }
    // A tab's page can be destroyed after its window, which takes its views with it.
    if (this.isMounted && this.view && !this.window.isDestroyed()) {
      this.window.contentView.removeChildView(this.view);
    }
    this.isMounted = false;
    this.lastBounds = null;
  }

  /** Makes the view on first use: sandboxed, its own narrow preload, no navigation and no popups. */
  private ensureView(): WebContentsView {
    if (this.view) {
      return this.view;
    }
    const view = new WebContentsView({
      webPreferences: {
        preload: join(__dirname, '../preload/trace.cjs'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webSecurity: true,
        allowRunningInsecureContent: false,
        experimentalFeatures: false,
      },
    });
    // The same corners as the tab view it covers, which sits just inside the content frame's rounded border: square
    // ones would poke past that border at all four corners.
    view.setBorderRadius(CONTENT_FRAME_RADIUS_PX - CONTENT_FRAME_BORDER_PX);
    view.webContents.on('will-navigate', (event) => event.preventDefault());
    view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    view.webContents.on('did-finish-load', () => {
      if (this.boundTabId !== null) {
        this.service.refresh(this.boundTabId);
      }
    });
    // Ctrl+Alt+T toggles the view from inside it too (the tab's own handler never sees keys pressed here).
    view.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && (input.control || input.meta) && input.alt && !input.shift && input.code === 'KeyT') {
        event.preventDefault();
        this.close();
      }
    });

    const ipc = view.webContents.ipc;
    const withTab = (handler: (tabId: string) => void) => () => {
      if (this.boundTabId !== null) {
        handler(this.boundTabId);
      }
    };
    const withHost = (handler: (tabId: string, host: string) => void) => (_event: unknown, raw: unknown) => {
      const parsed = traceHostRequestSchema.safeParse(raw);
      if (parsed.success && this.boundTabId !== null) {
        handler(this.boundTabId, parsed.data.host);
      }
    };
    ipc.on(IpcChannel.TraceSelect, withHost((tabId, host) => this.service.select(tabId, host)));
    ipc.on(IpcChannel.TraceCopyHost, withHost((tabId, host) => this.service.copyHostLink(tabId, host)));
    ipc.on(IpcChannel.TraceOpenHost, withHost((tabId, host) => this.service.openHostLink(tabId, host)));
    ipc.on(IpcChannel.TraceClose, withTab(() => this.close()));
    // The page places its tooltips within itself; the window's overlay wants them where the view sits.
    ipc.on(IpcChannel.TraceTooltip, (_event, raw: unknown) => {
      const parsed = tooltipSyncRequestSchema.safeParse(raw);
      if (!parsed.success) {
        return;
      }
      const { rect } = parsed.data;
      const origin = this.lastBounds;
      if (parsed.data.visible && (!this.isMounted || !origin || !rect)) {
        return;
      }
      this.deps.syncTooltip({
        ...parsed.data,
        rect: rect && origin ? { ...rect, top: rect.top + origin.y, left: rect.left + origin.x } : null,
      });
    });

    const devServerUrl = process.env['ELECTRON_RENDERER_URL'];
    if (!app.isPackaged && devServerUrl) {
      void view.webContents.loadURL(`${devServerUrl}/trace.html`);
    } else {
      void view.webContents.loadFile(join(__dirname, '../renderer/trace.html'));
    }
    this.view = view;
    return view;
  }
}

/**
 * Prints a self-contained page to PDF in a hidden window of its own: no script, sandboxed, in a throwaway in-memory
 * session (so the page never reaches history, the request log or the ad blocker's session), closed when done.
 * @param html The page, which must fetch nothing (`traceToHtml`'s CSP allows nothing).
 * @returns The PDF's bytes.
 */
async function printHtmlToPdf(html: string): Promise<Buffer> {
  const printer = new BrowserWindow({
    show: false,
    webPreferences: {
      partition: 'trace-report',
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      javascript: false,
      webSecurity: true,
    },
  });
  try {
    printer.webContents.on('will-navigate', (event) => event.preventDefault());
    printer.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    await printer.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    return await printer.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true });
  } finally {
    printer.destroy();
  }
}
