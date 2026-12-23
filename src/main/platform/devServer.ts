// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-17

import { app } from 'electron';

/**
 * The Vite dev server the app's own pages load from under `npm run dev` (electron-vite's `ELECTRON_RENDERER_URL`).
 * Never in a packaged build: there, anyone who could set the app's environment could otherwise swap every page of
 * the app, the chrome included, for their own.
 * @returns The server's address, or `undefined` to load the built pages from disk.
 */
export function rendererDevServerUrl(): string | undefined {
  if (app.isPackaged) {
    return undefined;
  }
  return process.env['ELECTRON_RENDERER_URL'] || undefined;
}
