// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-17

import { writeFile } from 'node:fs/promises';

/**
 * Marks a saved file as downloaded from the internet, as browsers do (Windows' "Mark of the Web", a
 * `Zone.Identifier` stream beside the file). Windows then warns before running it, and Office and other programs
 * open it in their protected view. Does nothing on other systems, and gives up quietly where the disk keeps no
 * such streams (FAT drives, some network shares).
 * @param path The file, already written.
 * @param sourceUrl Where it came from: noted only when it's a web address.
 */
export async function markFromInternet(path: string, sourceUrl?: string): Promise<void> {
  if (process.platform !== 'win32') {
    return;
  }
  const lines = ['[ZoneTransfer]', 'ZoneId=3'];
  if (sourceUrl && /^https?:\/\//i.test(sourceUrl) && !/[\r\n]/.test(sourceUrl)) {
    lines.push(`HostUrl=${sourceUrl}`);
  }
  try {
    // Called only once the file is written, so the stream lands beside it.
    await writeFile(`${path}:Zone.Identifier`, `${lines.join('\r\n')}\r\n`, { encoding: 'utf8', flag: 'w' });
  } catch {
    // Not marked: the file itself is saved all the same.
  }
}
