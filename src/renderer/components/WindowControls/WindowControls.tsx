// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-12

import { useEffect, useState } from 'react';
import { formatShortcut } from '../../lib/shortcuts';
import { OpenInNewWindowIcon } from '../icons';

interface WindowControlsProps {
  /** Whether some workspace is open in no window, for "Open new window" to open one on; otherwise it isn't shown. */
  readonly canOpenNewWindow: boolean;
  readonly onOpenNewWindow: () => void;
}

/**
 * The window-control buttons (minimize, open new window, maximize/restore,
 * close) that live at the right edge of `.titlebar`, standing in for the OS
 * titlebar's own now that the window runs frameless (see MainWindow.ts).
 * No app icon or title text sits alongside them — by design, not omission.
 * "Open new window" sits with them, just right of minimize: it's about
 * windows, not the page. It's only there while there are more workspaces
 * than windows, since each window needs a workspace of its own.
 */
export function WindowControls({ canOpenNewWindow, onOpenNewWindow }: WindowControlsProps) {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(
    () => window.portalogia.onWindowStateChanged((state) => setIsMaximized(state.isMaximized)),
    [],
  );

  return (
    <div className="window-controls">
      <button
        type="button"
        className="window-controls__button hover-glow chrome-tooltip"
        onClick={() => window.portalogia.minimizeWindow()}
        aria-label="Minimize"
        data-tooltip={`Minimize (${formatShortcut('Alt+M')})`}
      >
        <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
          <path d="M0 5H10" stroke="currentColor" strokeWidth="1" />
        </svg>
      </button>
      {canOpenNewWindow && (
        <button
          type="button"
          className="window-controls__button hover-glow chrome-tooltip"
          onClick={onOpenNewWindow}
          aria-label="Open new window"
          data-tooltip={`Open new window (${formatShortcut('Shift+O')})`}
        >
          <OpenInNewWindowIcon size={14} />
        </button>
      )}
      <button
        type="button"
        className="window-controls__button hover-glow chrome-tooltip"
        onClick={() => window.portalogia.toggleMaximizeWindow()}
        aria-label={isMaximized ? 'Restore' : 'Maximize'}
        data-tooltip={`${isMaximized ? 'Restore' : 'Maximize'} (${formatShortcut('Alt+Enter')})`}
      >
        {isMaximized ? (
          <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
            <path d="M2.5 0.5H9.5V7.5" stroke="currentColor" strokeWidth="1" fill="none" />
            <rect x="0.5" y="2.5" width="7" height="7" stroke="currentColor" strokeWidth="1" fill="none" />
          </svg>
        ) : (
          <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
            <rect x="0.5" y="0.5" width="9" height="9" stroke="currentColor" strokeWidth="1" fill="none" />
          </svg>
        )}
      </button>
      <button
        type="button"
        className="window-controls__button hover-glow window-controls__button--close chrome-tooltip"
        onClick={() => window.portalogia.closeWindow()}
        aria-label="Close"
        // Alt+F4 is the OS's own, on every platform this runs on the same way, so it is not `formatShortcut`'d.
        data-tooltip="Close (Alt+F4)"
      >
        <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
          <path d="M0 0L10 10M10 0L0 10" stroke="currentColor" strokeWidth="1" />
        </svg>
      </button>
    </div>
  );
}
