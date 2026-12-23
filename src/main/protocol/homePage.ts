// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-23

import type { RGB } from '@shared/color';
import type { Settings } from '@shared/settings';

/** The theme in use's two backgrounds, as CSS colours: what the home page and the tab fades are drawn in. */
export interface PageBackgrounds {
  readonly light: string;
  readonly dark: string;
}

function hex({ r, g, b }: RGB): string {
  return `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The backgrounds of the theme in use (Settings → Color), or the built-in theme's (the first) if it's gone.
 * @param color Settings' Color category.
 */
export function pageBackgrounds(color: Settings['color']): PageBackgrounds {
  const theme = color.themes.find((each) => each.id === color.activeThemeId) ?? color.themes[0];
  return theme ? { light: hex(theme.light), dark: hex(theme.dark) } : { light: '#f1f3f4', dark: '#202124' };
}

/**
 * The home page's background in the theme's colours. Inserted into an open home page when the theme changes, after
 * the page's own style, so it wins.
 */
export function homeBackgroundCss({ light, dark }: PageBackgrounds): string {
  return `body { background: light-dark(${light}, ${dark}); }`;
}

function pageStyle(backgrounds: PageBackgrounds): string {
  return `
  :root { color-scheme: light dark; }
  body {
    margin: 0;
    min-height: 100vh;
    box-sizing: border-box;
    background: light-dark(${backgrounds.light}, ${backgrounds.dark});
    /* A light/dark switch fades, like the app's own pages (THEME_FADE_MS), with the fluid moving on through it. */
    transition: background-color 600ms ease-in-out;
  }
`;
}

/**
 * Builds Portalogia's home page / new-tab page. Served by the `portalogia://home`
 * protocol handler in `main/index.ts` — a plain server-rendered page with
 * no script, in the theme's backgrounds.
 * @param backgrounds The theme in use's backgrounds (`pageBackgrounds`).
 * @returns A complete HTML document.
 */
export function buildHomePageHtml(backgrounds: PageBackgrounds): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>New Tab</title>
<style>${pageStyle(backgrounds)}</style>
</head>
<body>
</body>
</html>`;
}
