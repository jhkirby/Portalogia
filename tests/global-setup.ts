// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-10

import { execSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * The e2e suite launches the built app directly (`out-e2e/main/index.js`), not
 * the dev server — `electron-vite dev`'s hot-reload has nothing to do with
 * what a real install runs. Rebuilding here on every run means a stale
 * `out/` can never make a test pass (or fail) for the wrong reason.
 */
export default function globalSetup(): void {
  // Its own folder, not `out/`: `npm run dev` rewrites `out/main` and `out/preload` while it runs, which would swap
  // the app under a test run that's going at the same time.
  // Absolute: the renderer's build runs from `src/renderer` (its Vite root), so a relative folder put the pages in
  // `src/renderer/out-e2e` while main and the preloads went to `out-e2e`, and the app opened with no pages at all.
  execSync(`npx electron-vite build --outDir "${resolve(ROOT_DIR, 'out-e2e')}"`, { stdio: 'inherit', cwd: ROOT_DIR });
}
