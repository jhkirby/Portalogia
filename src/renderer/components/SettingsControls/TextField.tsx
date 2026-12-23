// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { useEffect, useState } from 'react';

interface TextFieldProps {
  readonly value: string;
  readonly placeholder?: string;
  /**
   * Called when the text is done (Enter, or the box loses focus).
   * @returns `null` once taken, or why it wasn't (shown under the box).
   */
  readonly onCommit: (value: string) => Promise<string | null> | string | null;
  readonly label: string;
}

/** A text box for an address or a path, saved once it's finished rather than at every key. */
export function TextField({ value, placeholder, onCommit, label }: TextFieldProps) {
  const [text, setText] = useState(value);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setText(value), [value]);
  const commit = async (): Promise<void> => {
    if (text === value) {
      setError(null);
      return;
    }
    setError(await onCommit(text));
  };
  return (
    <div className="settings-text">
      <input
        className={`settings-text__input${error ? ' settings-text__input--error' : ''}`}
        value={text}
        placeholder={placeholder}
        aria-label={label}
        spellCheck={false}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            void commit();
          }
        }}
      />
      {error && <span className="settings-text__error">{error}</span>}
    </div>
  );
}
