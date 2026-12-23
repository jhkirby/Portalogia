// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-23

import { useState, type ReactNode } from 'react';

/** A site's host from what was typed: an address or a bare host, lower case, without `www.`; `null` if it isn't one. */
export function siteFromInput(text: string): string | null {
  const trimmed = text.trim().toLowerCase();
  if (trimmed === '') {
    return null;
  }
  let host: string;
  try {
    host = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`).hostname;
  } catch {
    return null;
  }
  host = host.replace(/^www\./, '');
  return host === 'localhost' || /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? host : null;
}

interface SiteListProps {
  /** What the list is of, for its box and buttons ("Sites whose cookies are kept"). */
  readonly label: string;
  readonly items: readonly string[];
  /** Called with the new list after an add or a remove. */
  readonly onChange?: (items: readonly string[]) => void;
  /** Called to take one out, when that isn't a plain list change (the ad blocker's allowlist). */
  readonly onRemove?: (item: string) => void;
  /** Whether a site can be typed in to add it. */
  readonly canAdd?: boolean;
  /** Shown when the list is empty. */
  readonly empty: ReactNode;
}

/** A list of sites, each with a × to take it out, and, if `canAdd`, a box to type one in (Enter adds it). */
export function SiteList({ label, items, onChange, onRemove, canAdd = false, empty }: SiteListProps) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const add = (): void => {
    const site = siteFromInput(text);
    if (!site) {
      setError('Type a site, such as example.com');
      return;
    }
    setError(null);
    setText('');
    if (!items.includes(site)) {
      onChange?.([...items, site]);
    }
  };
  const remove = (site: string): void => {
    if (onRemove) {
      onRemove(site);
    } else {
      onChange?.(items.filter((item) => item !== site));
    }
  };
  return (
    <div className="settings-list" aria-label={label} role="group">
      {canAdd && (
        <div className="settings-text">
          <input
            className={`settings-text__input${error ? ' settings-text__input--error' : ''}`}
            value={text}
            placeholder="example.com"
            aria-label={`Add to ${label}`}
            spellCheck={false}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                add();
              }
            }}
          />
          {error && <span className="settings-text__error">{error}</span>}
        </div>
      )}
      {items.length === 0 ? (
        <span className="settings-list__empty">{empty}</span>
      ) : (
        <ul className="settings-list__items">
          {items.map((site) => (
            <li key={site} className="settings-list__item">
              <span className="settings-list__name">{site}</span>
              <button
                type="button"
                className="settings-list__remove hover-glow"
                aria-label={`Remove ${site}`}
                onClick={() => remove(site)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
