// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-09

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { SearchResults } from './components/SearchResults';
import { followSystemTheme } from './lib/themeFade';

// Shown inside a browser tab (`portalogia://search`), not the chrome: like the History page it follows the system
// theme, which main sets to the chrome's choice (`nativeTheme.themeSource`).
followSystemTheme();

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root element #root is missing from search.html');
}

createRoot(container).render(
  <StrictMode>
    <SearchResults />
  </StrictMode>,
);
