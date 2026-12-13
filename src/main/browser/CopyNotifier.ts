// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-12

/** What the clipboard holds, as far as telling one copy from the next. */
export interface ClipboardReading {
  /** Changes whenever what's held does (or near enough: two pictures alike in format are not told apart). */
  readonly signature: string;
  /** The size of what's held, worked out only when asked for (a picture has to be fetched to be measured). */
  readonly bytes: () => Promise<number>;
}

/** What `CopyNotifier` works with, passed in so it can be run without Electron. */
export interface CopyNotifierDeps {
  /** Reads the clipboard. */
  readonly readClipboard: () => Promise<ClipboardReading>;
  /** Whether one of the app's windows has the focus: a copy made in another app isn't announced. */
  readonly isAppFocused: () => boolean;
  /** Says how much was copied, in the stat bar of the tab `source` is (the focused window's active tab for `null`). */
  readonly announce: (bytes: number, source: Electron.WebContents | null) => void;
  readonly setInterval: (callback: () => void, ms: number) => unknown;
  readonly setTimeout: (callback: () => void, ms: number) => unknown;
}

/** How often the clipboard is looked at while the app has the focus. */
const POLL_MS = 500;

/**
 * How long after a page's copy event the clipboard is read: the event comes before the copy is written, and the write
 * itself comes from Chromium a moment later.
 */
const AFTER_COPY_EVENT_MS = 60;

/**
 * Finds out when something is copied in the app, and how big it is, for the stat bar's "Copied N bytes". Electron
 * has no clipboard-changed event, so two ways together:
 *
 * - A page's copy or cut (Ctrl+C, a context menu's Copy): its preload says so (`notePageCopy`), and it's announced
 *   even when the same text was copied before.
 * - Anything else that writes to it — a site's Copy button, the app's own copy buttons: the clipboard is looked at
 *   every half second while one of the app's windows has the focus, and a change is announced. A change made while
 *   the app was in the background (copying in another app) is taken in quietly when it comes back.
 */
export class CopyNotifier {
  private lastSignature: string | null = null;
  /** The app lost the focus since the clipboard was last read: whatever changed meanwhile came from elsewhere. */
  private wasAway = true;
  /** A read still under way: the next look waits for it rather than overlapping it. */
  private reading = false;

  constructor(private readonly deps: CopyNotifierDeps) {}

  /** Starts looking at the clipboard. Call once. */
  public start(): void {
    this.deps.setInterval(() => this.poll(), POLL_MS);
  }

  /**
   * A copy or cut happened in a page (or the chrome): announces what it put on the clipboard, once it's there.
   * @param source The page it happened in.
   */
  public notePageCopy(source: Electron.WebContents | null): void {
    this.deps.setTimeout(() => {
      void this.read(async (reading) => {
        this.lastSignature = reading.signature;
        const bytes = await reading.bytes();
        if (bytes > 0) {
          this.deps.announce(bytes, source);
        }
      });
    }, AFTER_COPY_EVENT_MS);
  }

  /** One look at the clipboard: announces a change made while the app had the focus. */
  private poll(): void {
    if (!this.deps.isAppFocused()) {
      this.wasAway = true;
      return;
    }
    if (this.reading) {
      return;
    }
    void this.read(async (reading) => {
      const changed = this.lastSignature !== null && reading.signature !== this.lastSignature;
      const quiet = this.wasAway;
      this.lastSignature = reading.signature;
      this.wasAway = false;
      if (!changed || quiet) {
        return;
      }
      const bytes = await reading.bytes();
      if (bytes > 0) {
        this.deps.announce(bytes, null);
      }
    });
  }

  /**
   * Reads the clipboard and hands the reading on, one read at a time; a failed read (the clipboard held by another
   * app for a moment) is skipped, and the next look tries again.
   * @param use What to do with the reading.
   */
  private async read(use: (reading: ClipboardReading) => Promise<void>): Promise<void> {
    this.reading = true;
    try {
      await use(await this.deps.readClipboard());
    } catch {
      // Nothing to announce this time.
    } finally {
      this.reading = false;
    }
  }
}
