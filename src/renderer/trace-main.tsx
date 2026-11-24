// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { TraceViewer } from './components/TraceViewer';
import { watchAccentColor } from './lib/accentStorage';
import { installChromeTooltips } from './lib/chromeTooltips';
import { followSystemTheme } from './lib/themeFade';

// A separate renderer from the chrome's, so it doesn't inherit `<html data-theme>`: like the History page, it follows
// the system theme, which main sets to the chrome's choice (`nativeTheme.themeSource`).
followSystemTheme();
watchAccentColor();
// The chrome's own tooltips, drawn by the same overlay, rather than the native `title` (late, and in its own look).
installChromeTooltips((payload) => window.portalogiaTrace.syncTooltip(payload));

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root element #root is missing from trace.html');
}

createRoot(container).render(
  <StrictMode>
    <TraceViewer />
  </StrictMode>,
);
