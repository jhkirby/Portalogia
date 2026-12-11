// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import type { BrowserWindow, Rectangle, WebContentsView } from 'electron';
import { IpcChannel, type ContentSnapshotInsets, type UnfocusCoverMessage } from '@shared/ipc-contract';

/** How long the chrome may take to put the picture up before the page is left showing instead. */
const SHOW_TIMEOUT_MS = 250;

/** How long the blur takes to fade in or out (load-blur.css's transition, which the chrome's picture uses). */
export const UNFOCUS_BLUR_MS = 300;

/** The longest the capture waits for a page to draw a frame (`waitForPaint`) before it takes what's there. */
const PAINT_WAIT_MS = 500;

/**
 * How often, and how many times, a capture is taken again until the page has settled: about 2 s at most. A tab shown
 * again fades its page in, so the first captures can catch it part drawn.
 */
const BLANK_RETRY_MS = 100;
const BLANK_RETRIES = 20;

/** How long the picture stays once the live page is back over it: long enough for the page to be on screen first. */
const CLEAR_DELAY_MS = 60;

/**
 * The still picture an unfocused tab is shown as (`ContentState`'s `'unfocused'`). The page is captured, the chrome
 * draws the picture where the page sits and blurs it in, and the page's own view is hidden under it, so nothing in the
 * page can be clicked, scrolled or typed into. Coming back, the blur fades out of the picture first, then the live page
 * is shown over it and the picture taken down.
 *
 * Only says what the chrome should draw: `TabManager` hides and shows the view, and decides when.
 */
export class UnfocusCover {
  private nextId = 1;
  /** The picture up now, or `null`. */
  private currentId: number | null = null;
  private pending: { readonly id: number; readonly resolve: (shown: boolean) => void } | null = null;
  private clearTimer: ReturnType<typeof setTimeout> | null = null;

  /** @param window The window whose chrome draws the picture. */
  public constructor(private readonly window: BrowserWindow) {}

  /**
   * Captures a page and has the chrome put its picture up in the page's place, then blur it.
   * @param view The page's view, on show.
   * @param crop The part of the view to keep, in its own CSS pixels (all of it but a stat bar the chrome draws instead).
   * @param insets Where that part sits in the chrome's tab area.
   * @param radius The page's corner radius, in CSS pixels.
   * @param bordered Whether the chrome draws the frame's border around it (see `UnfocusCoverMessage`).
   * @param stillWanted Asked before the picture goes up: false once the caller has moved on (another tab shown).
   * @returns The picture's id once it's on screen, or `null` if it couldn't be put up.
   */
  public async cover(
    view: WebContentsView,
    crop: Rectangle,
    insets: ContentSnapshotInsets,
    radius: number,
    bordered: boolean,
    stillWanted: () => boolean,
  ): Promise<number | null> {
    if (crop.width <= 0 || crop.height <= 0 || this.window.webContents.isDestroyed() || view.webContents.isDestroyed()) {
      return null;
    }
    // A tab just shown again (its view only now back in the window) hasn't drawn yet: captured at once, its picture
    // would be the view's bare background.
    await waitForPaint(view);
    if (this.window.webContents.isDestroyed() || view.webContents.isDestroyed()) {
      return null;
    }
    let bitmap: Buffer = Buffer.alloc(0);
    let size = { width: 0, height: 0 };
    // A page just put back on screen takes a moment to look as it will: until its first frame, the capture is the
    // view's bare background (one flat colour), and then it fades in. Taken again until two captures running match
    // (it has settled), for a while.
    let previous: Uint32Array | null = null;
    for (let attempt = 0; attempt <= BLANK_RETRIES; attempt++) {
      if (attempt > 0) {
        await new Promise((resolve) => setTimeout(resolve, BLANK_RETRY_MS));
      }
      if (!stillWanted() || this.window.webContents.isDestroyed() || view.webContents.isDestroyed()) {
        return null;
      }
      try {
        const image = await view.webContents.capturePage(crop);
        size = image.getSize();
        // Raw BGRA: copying it is far quicker than encoding a PNG, and keeps a page's see-through margins.
        bitmap = image.toBitmap();
      } catch {
        return null;
      }
      const signature = sampleOf(bitmap);
      if (size.width > 0 && size.height > 0 && !isFlat(signature) && previous !== null && sameSample(signature, previous)) {
        break;
      }
      previous = signature;
    }
    if (size.width <= 0 || size.height <= 0 || !stillWanted() || this.window.webContents.isDestroyed()) {
      return null;
    }
    this.cancelPending();
    this.cancelClear();
    const id = this.nextId++;
    this.currentId = id;
    const shown = new Promise<boolean>((resolve) => {
      this.pending = { id, resolve };
      setTimeout(() => resolve(false), SHOW_TIMEOUT_MS);
    });
    this.send({ kind: 'show', id, insets, radius, bordered, bitmap, pixelWidth: size.width, pixelHeight: size.height });
    if (await shown) {
      return id;
    }
    if (this.currentId === id) {
      this.clear();
    }
    return null;
  }

  /**
   * The chrome has the picture on screen (`UnfocusCoverShown`).
   * @param id The picture's id.
   */
  public shown(id: number): void {
    if (this.pending?.id === id) {
      this.pending.resolve(true);
      this.pending = null;
    }
  }

  /**
   * The page moved: the picture follows it.
   * @param insets Where the page sits in the chrome's tab area now.
   */
  public move(insets: ContentSnapshotInsets): void {
    if (this.currentId !== null) {
      this.send({ kind: 'move', id: this.currentId, insets });
    }
  }

  /**
   * Fades the blur out of the picture, for the page to come back.
   * @returns Once the blur is gone (the page can be shown over the picture then).
   */
  public reveal(): Promise<void> {
    if (this.currentId === null) {
      return Promise.resolve();
    }
    this.cancelPending();
    this.send({ kind: 'reveal', id: this.currentId });
    return new Promise((resolve) => setTimeout(resolve, UNFOCUS_BLUR_MS));
  }

  /**
   * Takes the picture down, once the live page is back over it.
   * @param delayMs How long to leave it first; 0 at once.
   */
  public clear(delayMs = 0): void {
    const id = this.currentId;
    if (id === null) {
      return;
    }
    this.currentId = null;
    this.cancelPending();
    this.cancelClear();
    const send = (): void => this.send({ kind: 'clear', id });
    if (delayMs <= 0) {
      send();
    } else {
      this.clearTimer = setTimeout(() => {
        this.clearTimer = null;
        send();
      }, delayMs);
    }
  }

  /** Takes the picture down after the live page has had a moment to paint over it. */
  public clearSoon(): void {
    this.clear(CLEAR_DELAY_MS);
  }

  private send(message: UnfocusCoverMessage): void {
    if (!this.window.isDestroyed() && !this.window.webContents.isDestroyed()) {
      this.window.webContents.send(IpcChannel.UiUnfocusCover, message);
    }
  }

  /** Gives up on a picture still waiting to be shown. */
  private cancelPending(): void {
    this.pending?.resolve(false);
    this.pending = null;
  }

  private cancelClear(): void {
    if (this.clearTimer !== null) {
      clearTimeout(this.clearTimer);
      this.clearTimer = null;
    }
  }
}

/**
 * Waits for a page to draw its next frames: two animation frames, so one has reached the screen. Gives up after
 * `PAINT_WAIT_MS` (a page busy with a script, or one that never answers).
 * @param view The page's view, on show.
 */
async function waitForPaint(view: WebContentsView): Promise<void> {
  const painted = view.webContents
    .executeJavaScript('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))', true)
    .catch(() => false);
  await Promise.race([painted, new Promise((resolve) => setTimeout(resolve, PAINT_WAIT_MS))]);
}

/** How many pixels `sampleOf` reads, spread evenly through a picture. */
const SAMPLE_COUNT = 2003;

/**
 * A spread of a picture's pixels, to tell cheaply whether it's blank or has changed, without reading all of it.
 * @param bitmap The picture, BGRA.
 * @returns The sampled pixels.
 */
function sampleOf(bitmap: Buffer): Uint32Array {
  const pixels = Math.floor(bitmap.length / 4);
  const sample = new Uint32Array(pixels === 0 ? 0 : SAMPLE_COUNT);
  for (let i = 0; i < sample.length; i++) {
    sample[i] = bitmap.readUInt32LE(Math.floor((i * pixels) / SAMPLE_COUNT) * 4);
  }
  return sample;
}

/**
 * Whether a picture is one flat colour — the view's bare background, before its page has drawn.
 * @param sample The picture's sampled pixels (`sampleOf`).
 * @returns `true` if they're all the same, or there are none.
 */
function isFlat(sample: Uint32Array): boolean {
  return sample.every((pixel) => pixel === sample[0]);
}

/**
 * Whether two pictures' samples match: the page hasn't changed between them.
 * @param a One picture's sampled pixels.
 * @param b The other's.
 * @returns `true` if every sampled pixel is the same.
 */
function sameSample(a: Uint32Array, b: Uint32Array): boolean {
  return a.length === b.length && a.every((pixel, i) => pixel === b[i]);
}
