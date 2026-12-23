// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

import { randomBytes } from 'node:crypto';
import { realpathSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { LOCAL_PAGE_SCHEME } from '@shared/constants';

/**
 * The folders of the web pages opened from the computer, each under a random id of its own (SEC-003). A page opened
 * with "Open web page" is served as `portalogia-local://<id>/<its name>` rather than as a `file:` address: its own
 * folder (and the folders inside it) is all that address can reach, so its pictures, styles and scripts still load,
 * but nothing else on the computer does. Each opened page has its own id, so its own origin: two opened pages can't
 * read each other's folders either.
 *
 * Kept for the run only: a page's address means nothing after a restart, and a tab restored to one is shown the
 * "open it again" page.
 */
export class LocalPageFolders {
  /** Each id's folder, as its real path (links followed), so a link inside it can't lead out. */
  private readonly folders = new Map<string, string>();

  /**
   * Gives a page picked from the computer an address of its own.
   * @param filePath The page's full path, as the open dialog gave it.
   * @returns The address to load.
   */
  public register(filePath: string): string {
    const id = randomBytes(16).toString('hex');
    this.folders.set(id, realpathSync(dirname(filePath)));
    return `${LOCAL_PAGE_SCHEME}://${id}/${encodeURIComponent(basename(filePath))}`;
  }

  /**
   * The file an address names, if it's one of an opened page's folder's own.
   * @param url The address asked for.
   * @returns The file's real path, or `null` for an unknown id, a path leading out of the folder, a folder, or a
   *   missing file.
   */
  public resolve(url: string): string | null {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return null;
    }
    const folder = parsed.protocol === `${LOCAL_PAGE_SCHEME}:` ? this.folders.get(parsed.hostname) : undefined;
    if (!folder) {
      return null;
    }
    let parts: string[];
    try {
      parts = parsed.pathname.split('/').filter((part) => part !== '').map((part) => decodeURIComponent(part));
    } catch {
      return null;
    }
    // A decoded part may not carry a separator or a drive of its own, nor climb out.
    if (parts.some((part) => part === '..' || part.includes('/') || part.includes('\\') || part.includes(':') || part.includes('\0'))) {
      return null;
    }
    let real: string;
    try {
      // The real path, so a shortcut or link inside the folder that points elsewhere is followed — and refused.
      real = realpathSync(join(folder, ...parts));
    } catch {
      return null;
    }
    // A folder itself is never served: Chromium would list what's in it.
    return isInside(folder, real) && statSync(real).isFile() ? real : null;
  }
}

/** Whether a path is the folder itself or somewhere inside it. */
function isInside(folder: string, path: string): boolean {
  const between = relative(folder, path);
  return between === '' || (!between.startsWith(`..${sep}`) && between !== '..' && !isAbsolute(between));
}
