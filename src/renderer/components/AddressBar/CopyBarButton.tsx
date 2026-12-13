// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-12

import { useEffect, useRef, useState } from 'react';
import { CheckIcon, CopyIcon } from '../icons';

/** How long the button shows its tick after a copy, in ms — as long as a code block's "Copied" (`CodeBlockControls`). */
const COPIED_MS = 1200;

interface CopyBarButtonProps {
  /** The tab whose bar this is: main copies what the bar shows for it (`copyTabAddress`). */
  readonly tabId: string;
}

/**
 * Copies what a bar holds to the clipboard: the address bar's address, or the file bar's file name. Sits at the bar's
 * right end, just left of Reload where there is one, and shows when Reload would — once the load is done, while the
 * pointer is over the bar and nothing is being typed in it (address-bar.css). A tick stands in for its icon for a
 * moment after a copy.
 */
export function CopyBarButton({ tabId }: CopyBarButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    },
    [],
  );

  const copy = (): void => {
    // Through main, not `navigator.clipboard`: that wants the chrome's page focused, and the tab's own page usually has
    // the keyboard.
    void window.portalogia.copyTabAddress(tabId).then((result) => {
      if (!result.ok) {
        return;
      }
      setCopied(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => setCopied(false), COPIED_MS);
    });
  };

  return (
    <button
      type="button"
      className="address-bar__copy hover-glow chrome-tooltip"
      // Taken by the press, not left with the button: focusing it would count as editing the bar, and hide it.
      onMouseDown={(event) => event.preventDefault()}
      onClick={copy}
      aria-label={copied ? 'Copied' : 'Copy to clipboard'}
      data-tooltip={copied ? 'Copied' : 'Copy to clipboard'}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </button>
  );
}
