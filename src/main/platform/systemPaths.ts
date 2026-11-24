// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { win32 } from 'node:path';

/**
 * The full path of a program in Windows' own `System32` folder, e.g. `C:\Windows\System32\tracert.exe`.
 *
 * Always launch Windows' tools by full path, never by bare name: on Windows, `spawn('tracert')` looks in the current
 * working directory before `PATH`, so a `tracert.exe` planted wherever the app happened to be started from would run
 * in its place (an untrusted search path, CWE-426). The platform monitors (`WifiMonitor`, `AudioMonitor` and the rest)
 * build their paths the same way.
 * @param parts The path below `System32`, e.g. `'tracert.exe'` or `'WindowsPowerShell', 'v1.0', 'powershell.exe'`.
 * @param systemRoot Windows' folder; `%SystemRoot%` by default, and `C:\Windows` when that isn't set.
 */
export function system32Path(parts: readonly string[], systemRoot: string = process.env['SystemRoot'] ?? 'C:\\Windows'): string {
  // An unset or relative value would bring the search-path problem straight back: fall back to the usual folder.
  const root = win32.isAbsolute(systemRoot) ? systemRoot : 'C:\\Windows';
  return win32.join(root, 'System32', ...parts);
}
