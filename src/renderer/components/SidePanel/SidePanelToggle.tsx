// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-10-24

import { shortcutOf } from '../../lib/shortcuts';
import { CornerButton } from './CornerButton';

interface SidePanelToggleProps {
  readonly open: boolean;
  /** What the panel holds, for the button's label: "Show <what>" / "Hide <what>". */
  readonly what: string;
  readonly onToggle: () => void;
}

/**
 * The button in the top-right corner of a note or PDF that shows and hides
 * its side panel (Ctrl+Alt+B does too). Filled while the panel is open;
 * hovering fills it a shade further either way.
 */
export function SidePanelToggle({ open, what, onToggle }: SidePanelToggleProps) {
  return (
    <CornerButton
      label={`${open ? 'Hide' : 'Show'} ${what}`}
      shortcut={shortcutOf('sidePanel')}
      pressed={open}
      onClick={onToggle}
    >
      ☰
    </CornerButton>
  );
}
