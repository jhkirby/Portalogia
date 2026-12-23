// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-17

import { statSync } from 'node:fs';
import { posix, win32 } from 'node:path';

/**
 * Finds a program by name on `PATH`, the way a shell would, but never in the current folder: on Windows,
 * `spawn('python')` looks in its working directory before `PATH`, so a `python.exe` left beside a note would run in
 * place of the real one (an untrusted search path, CWE-426). Relative `PATH` entries are skipped for the same reason.
 * @param command A bare name (`python`) or a full path, which is returned as it is.
 * @param env The environment whose `PATH` is searched.
 * @param platform The platform's rules: on Windows, `.com` and `.exe` are tried, as `spawn` itself tries them.
 * @param isFile Whether a path is a file; injected for tests.
 * @returns The program's full path, or `null` if it isn't installed.
 */
export function findProgram(
  command: string,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  isFile: (path: string) => boolean = defaultIsFile,
): string | null {
  const paths = platform === 'win32' ? win32 : posix;
  if (paths.isAbsolute(command)) {
    return command;
  }
  // Windows' variable is `Path`, and the environment's own keys keep its case.
  const pathKey = Object.keys(env).find((key) => key.toUpperCase() === 'PATH') ?? 'PATH';
  const folders = (env[pathKey] ?? '')
    .split(platform === 'win32' ? ';' : ':')
    .map((folder) => folder.trim().replace(/^"(.*)"$/, '$1'))
    .filter((folder) => folder !== '' && paths.isAbsolute(folder));
  const names =
    platform === 'win32' && !/\.(com|exe)$/i.test(command) ? [`${command}.com`, `${command}.exe`] : [command];
  for (const folder of folders) {
    for (const name of names) {
      const candidate = paths.join(folder, name);
      if (isFile(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

function defaultIsFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}
