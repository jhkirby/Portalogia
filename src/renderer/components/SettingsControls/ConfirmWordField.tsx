// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-23

import { useState } from 'react';
import { acceptConfirmInput } from '../ClearHistoryPopup';

interface ConfirmWordFieldProps {
  /** What typing the word does ("Reset this category"), as its tooltip. */
  readonly action: string;
  /** The word to type, in capitals (RESET); any case may be typed. */
  readonly word: string;
  readonly onConfirm: () => void;
}

/**
 * Something that can't be undone (settings.md, "Danger buttons"), asked for the way the app's DELETE and REVERT
 * popups ask (`ConfirmWordPopup`), in their box's style: the word is typed in and Enter goes ahead. Only the letters
 * that spell the word are kept, and the box turns red once it's spelled out. Escape empties it and leaves it, without
 * closing the popup it sits in.
 */
export function ConfirmWordField({ action, word, onConfirm }: ConfirmWordFieldProps) {
  const [typed, setTyped] = useState('');
  const ready = typed === word;
  return (
    <input
      // Red once the word is spelled out: Enter will now go ahead.
      className={`bookmark-popup__input clear-history__confirm confirm-word-field${ready ? ' clear-history__confirm--ready' : ''}`}
      value={typed}
      placeholder={word}
      title={action}
      aria-label={`Type ${word} to confirm`}
      spellCheck={false}
      autoComplete="off"
      onChange={(event) => setTyped(acceptConfirmInput(typed, event.target.value, word))}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && ready) {
          event.preventDefault();
          setTyped('');
          onConfirm();
        } else if (event.key === 'Escape') {
          // Only this box lets go, not the popup around it.
          event.preventDefault();
          event.nativeEvent.stopImmediatePropagation();
          setTyped('');
          event.currentTarget.blur();
        }
      }}
    />
  );
}
