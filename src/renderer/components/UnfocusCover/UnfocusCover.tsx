// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-11

import { useEffect, useRef } from 'react';
import type { ContentSnapshotInsets } from '@shared/ipc-contract';
import '../../styles/components/unfocus-cover.css';

/**
 * Draws main's BGRA picture into a canvas.
 * @param bitmap The picture, BGRA.
 * @param width Its width in pixels.
 * @param height Its height in pixels.
 * @returns The canvas.
 */
function drawPicture(bitmap: Uint8Array, width: number, height: number): HTMLCanvasElement {
  // ImageData wants RGBA: red and blue swapped, a pixel at a time, on a copy that's sure to be aligned for it.
  const pixels = new Uint32Array(bitmap.slice().buffer, 0, width * height);
  for (let i = 0; i < pixels.length; i++) {
    const pixel = pixels[i] ?? 0;
    pixels[i] = (pixel & 0xff00ff00) | ((pixel >>> 16) & 0xff) | ((pixel & 0xff) << 16);
  }
  const canvas = document.createElement('canvas');
  canvas.className = 'unfocus-cover__picture';
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), width, height), 0, 0);
  return canvas;
}

/**
 * Pins an element to the tab area by insets.
 * @param element The element.
 * @param insets Where it sits.
 */
function place(element: HTMLElement, insets: ContentSnapshotInsets): void {
  element.style.left = `${insets.left}px`;
  element.style.top = `${insets.top}px`;
  element.style.right = `${insets.right}px`;
  element.style.bottom = `${insets.bottom}px`;
}

/**
 * The still an unfocused tab is shown as (main's `UnfocusCover`), where its page sits; the page itself is hidden
 * under it, so nothing in it can be used. A left click on it focuses the tab, a right click edits it. Built straight
 * into the DOM, like `ContentSnapshot`: it has to be up as fast as possible.
 */
export function UnfocusCover() {
  const coverRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const cover = coverRef.current;
    if (!cover) {
      return undefined;
    }
    let currentId = 0;
    return window.portalogia.onUnfocusCover((message) => {
      if (message.kind !== 'show' && message.id !== currentId) {
        // About a picture a newer one has replaced.
        return;
      }
      switch (message.kind) {
        case 'show': {
          currentId = message.id;
          place(cover, message.insets);
          cover.style.borderRadius = `${message.radius}px`;
          cover.classList.toggle('unfocus-cover--bordered', message.bordered);
          cover.replaceChildren(drawPicture(message.bitmap, message.pixelWidth, message.pixelHeight));
          cover.hidden = false;
          // Once the picture is painted over the page, tell main (it hides the page).
          requestAnimationFrame(() =>
            setTimeout(() => {
              if (currentId === message.id) {
                window.portalogia.reportUnfocusCoverShown(message.id);
              }
            }, 0),
          );
          return;
        }
        case 'move':
          place(cover, message.insets);
          return;
        case 'clear':
          cover.hidden = true;
          cover.replaceChildren();
          return;
      }
    });
  }, []);

  return (
    <div
      ref={coverRef}
      className="unfocus-cover"
      hidden
      aria-label="Unfocused page: click to focus it, right-click to edit it"
      onClick={(event) => {
        if (event.button === 0) {
          void window.portalogia.setContentState('focused');
        }
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        void window.portalogia.setContentState('editing');
      }}
    />
  );
}
