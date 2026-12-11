// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import { useEffect, useRef } from 'react';
import type { ContentSnapshotInsets } from '@shared/ipc-contract';
import '../../styles/components/unfocus-cover.css';

/** The class that fades the blurred picture in; taken off, it fades out (unfocus-cover.css). */
const BLURRED_CLASS = 'unfocus-cover--blurred';

/** How far the picture is blurred, in CSS pixels: as far as a page loading behind its blur (load-blur.css). */
const BLUR_CSS_PX = 16;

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
 * The picture blurred, out to its very edges. A CSS blur fades a picture's edges into what's behind it (the app's
 * background would show through, around the frame); here the picture's outermost pixels are first drawn out past its
 * edges, so the blur near an edge mixes only the page's own colours and the picture stays solid to the border.
 * @param sharp The picture (`drawPicture`).
 * @returns A canvas the same size, blurred.
 */
function blurPicture(sharp: HTMLCanvasElement): HTMLCanvasElement {
  const { width, height } = sharp;
  const radius = Math.ceil(BLUR_CSS_PX * window.devicePixelRatio);
  // Three times the blur's radius: past that it reaches nothing.
  const pad = radius * 3;
  const padded = document.createElement('canvas');
  padded.width = width + pad * 2;
  padded.height = height + pad * 2;
  const context = padded.getContext('2d');
  const blurred = document.createElement('canvas');
  blurred.className = 'unfocus-cover__picture unfocus-cover__picture--blurred';
  blurred.width = width;
  blurred.height = height;
  const out = blurred.getContext('2d');
  if (!context || !out) {
    return blurred;
  }
  context.imageSmoothingEnabled = false;
  context.drawImage(sharp, pad, pad);
  // The outermost few pixels may hold the frame's edge (the accent of a page that just had the keyboard), which the
  // blur would smear inward: the row or column `inset` pixels in is drawn out past the edge instead, over them too.
  const inset = Math.min(Math.round(3 * window.devicePixelRatio), Math.floor(Math.min(width, height) / 4));
  const right = width - 1 - inset;
  const bottom = height - 1 - inset;
  const far = pad + inset;
  // The edges, each stretched outward; then the corners, each one pixel spread over its square.
  context.drawImage(sharp, 0, inset, width, 1, pad, 0, width, far);
  context.drawImage(sharp, 0, bottom, width, 1, pad, pad + height - inset, width, far);
  context.drawImage(sharp, inset, 0, 1, height, 0, pad, far, height);
  context.drawImage(sharp, right, 0, 1, height, pad + width - inset, pad, far, height);
  context.drawImage(sharp, inset, inset, 1, 1, 0, 0, far, far);
  context.drawImage(sharp, right, inset, 1, 1, pad + width - inset, 0, far, far);
  context.drawImage(sharp, inset, bottom, 1, 1, 0, pad + height - inset, far, far);
  context.drawImage(sharp, right, bottom, 1, 1, pad + width - inset, pad + height - inset, far, far);
  out.filter = `blur(${radius}px)`;
  out.drawImage(padded, -pad, -pad);
  return blurred;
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
 * The blurred still an unfocused tab is shown as (main's `UnfocusCover`), where its page sits; the page itself is
 * hidden under it, so nothing in it can be used. A left click on it focuses the tab, a right click edits it. Built
 * straight into the DOM, like `ContentSnapshot`: it has to be up as fast as possible.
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
          cover.classList.remove(BLURRED_CLASS);
          const sharp = drawPicture(message.bitmap, message.pixelWidth, message.pixelHeight);
          // The blurred picture over the sharp one, faded in and out (unfocus-cover.css).
          cover.replaceChildren(sharp, blurPicture(sharp));
          cover.hidden = false;
          // Once the sharp picture is painted over the page, tell main (it hides the page) and blur it in.
          requestAnimationFrame(() =>
            setTimeout(() => {
              if (currentId === message.id) {
                window.portalogia.reportUnfocusCoverShown(message.id);
                cover.classList.add(BLURRED_CLASS);
              }
            }, 0),
          );
          return;
        }
        case 'move':
          place(cover, message.insets);
          return;
        case 'reveal':
          cover.classList.remove(BLURRED_CLASS);
          return;
        case 'clear':
          cover.hidden = true;
          cover.classList.remove(BLURRED_CLASS);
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
