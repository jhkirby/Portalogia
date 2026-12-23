// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-17

import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** The biggest image Download will save. */
export const MAX_IMAGE_BYTES = 50 * 1024 * 1024;

/** The file extension to save an image type as. */
const EXTENSION_BY_TYPE: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
};

/** A file name ending in an image's extension. */
const IMAGE_FILE_NAME = /^[^.]+\.(?:jpe?g|png|gif|webp|svg|avif|bmp|ico)$/i;
const IMAGE_EXTENSION = /\.(?:jpe?g|png|gif|webp|svg|avif|bmp|ico)$/i;

/** Why a download didn't save. `cancelled` is the person closing the dialog, not a failure. */
export type ImageDownloadResult =
  | { readonly ok: true; readonly path: string }
  | { readonly ok: false; readonly reason: 'cancelled' | 'not-image' | 'too-large' | 'network' | 'write' };

/** What a download needs from the outside world; injectable so it can be tested without Electron. */
export interface ImageDownloadDeps {
  /** Shows the save dialog; resolves to the chosen path, or `null` if cancelled. */
  readonly chooseSavePath: (defaultPath: string) => Promise<string | null>;
  readonly fetchImage: (url: string) => Promise<Response>;
  readonly writeFile?: (path: string, data: Uint8Array) => Promise<void>;
  /** Marks the saved file as from the internet (`markFromInternet` in the app); nothing by default. */
  readonly markDownloaded?: (path: string, sourceUrl: string) => Promise<void>;
  /** The folder the dialog opens in (the system Pictures folder in the app). */
  readonly defaultFolder: string;
}

/**
 * A file name to offer in the save dialog: the address's own file name when it has a sensible one, else the result's
 * title, made safe for Windows file names.
 * @param imageUrl The image's address.
 * @param title The result's title.
 */
export function suggestedImageName(imageUrl: string, title: string): string {
  let fromUrl = '';
  try {
    fromUrl = decodeURIComponent(new URL(imageUrl).pathname.split('/').pop() ?? '');
  } catch {
    fromUrl = '';
  }
  // Only an image's own extension is kept: a server could otherwise suggest `photo.exe`. Anything else gets the
  // image's extension once its type is known (`downloadImage`).
  const base = (IMAGE_FILE_NAME.test(fromUrl) ? fromUrl : title || 'image').trim();
  // Characters Windows refuses in a file name, and control characters, become spaces; the result is kept short.
  // eslint-disable-next-line no-control-regex
  const safe = base.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  return safe || 'image';
}

/**
 * Saves one image the person chose, asking where every time. Only `http:`/`https:` addresses are fetched, the
 * response must be an image, and it's capped at `MAX_IMAGE_BYTES` while it streams in (a lying `Content-Length`
 * can't get past it).
 * @param imageUrl The image's address.
 * @param title The result's title, for the suggested file name.
 * @param deps The dialog, network and disk.
 */
export async function downloadImage(imageUrl: string, title: string, deps: ImageDownloadDeps): Promise<ImageDownloadResult> {
  if (!/^https?:\/\//i.test(imageUrl) || !URL.canParse(imageUrl)) {
    return { ok: false, reason: 'not-image' };
  }
  const path = await deps.chooseSavePath(join(deps.defaultFolder, suggestedImageName(imageUrl, title)));
  if (path === null) {
    return { ok: false, reason: 'cancelled' };
  }

  let response: Response;
  try {
    response = await deps.fetchImage(imageUrl);
  } catch {
    return { ok: false, reason: 'network' };
  }
  const type = (response.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (!response.ok || !type.startsWith('image/')) {
    return { ok: false, reason: response.ok ? 'not-image' : 'network' };
  }
  const declared = Number(response.headers.get('content-length') ?? '0');
  if (declared > MAX_IMAGE_BYTES) {
    return { ok: false, reason: 'too-large' };
  }

  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    const reader = response.body?.getReader();
    if (!reader) {
      return { ok: false, reason: 'network' };
    }
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      total += value.byteLength;
      if (total > MAX_IMAGE_BYTES) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, reason: 'too-large' };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, reason: 'network' };
  }

  const data = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.byteLength;
  }
  // A name without an image's extension gets the image's own, so the file opens as what it is, never as a program.
  const extension = EXTENSION_BY_TYPE[type];
  const finalPath = extension && !IMAGE_EXTENSION.test(path) ? `${path}.${extension}` : path;
  try {
    await (deps.writeFile ?? writeFile)(finalPath, data);
  } catch {
    return { ok: false, reason: 'write' };
  }
  await deps.markDownloaded?.(finalPath, imageUrl);
  return { ok: true, path: finalPath };
}
