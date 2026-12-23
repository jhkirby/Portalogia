// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { GateScreen } from './components/GateScreen';
import { watchAccentColor } from './lib/accentStorage';
import { applyStoredTheme } from './lib/themeFade';

// The password screen shares the chrome's origin, so it opens in the theme and accent the app last had, read from the
// chrome's own storage. Nothing here is written back.
applyStoredTheme();
watchAccentColor();

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root element #root is missing from setup.html');
}

createRoot(container).render(
  <StrictMode>
    <GateScreen />
  </StrictMode>,
);
