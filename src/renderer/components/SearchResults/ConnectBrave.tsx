// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-09

import { useState, type FormEvent } from 'react';

/** Where a Brave Search API key is made. */
const BRAVE_API_SIGNUP_URL = 'https://api-dashboard.search.brave.com/';

/**
 * Shown instead of results when no key is set, or Brave refused the one saved: asks for a Brave Search API key.
 * The key goes straight to main, which keeps it encrypted; this page never sees it again.
 * @param props.refused Whether the last key was refused (then says so).
 * @param props.onSaved Called once a key is saved, to search again.
 */
export function ConnectBrave({ refused, onSaved }: { readonly refused: boolean; readonly onSaved: () => void }) {
  const [key, setKey] = useState('');
  const [problem, setProblem] = useState<string | null>(refused ? "That key wasn't accepted. Check it and try again." : null);
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const api = window.portalogiaSearch;
    if (!api || saving) {
      return;
    }
    setSaving(true);
    const saved = await api.setKey(key).catch(() => false);
    setSaving(false);
    if (saved) {
      setKey('');
      onSaved();
    } else {
      setProblem("That doesn't look like a key, or it couldn't be saved securely on this computer.");
    }
  };

  return (
    <form className="search__connect" onSubmit={(event) => void submit(event)}>
      <h2 className="search__connect-title">Connect Brave Search</h2>
      <p className="search__connect-text">
        Search results come from the Brave Search API, using your own key. It's kept encrypted on this computer and
        only ever sent to Brave.
      </p>
      <p className="search__connect-text">
        <a href={BRAVE_API_SIGNUP_URL} target="_blank" rel="noreferrer">
          Get a key from Brave
        </a>
        . The free credits are limited each month; Portalogia sends searches to Google once they're used up.
      </p>
      <label className="search__connect-field">
        <span>API key</span>
        <input
          type="password"
          value={key}
          onChange={(event) => {
            setKey(event.target.value);
            setProblem(null);
          }}
          autoComplete="off"
          spellCheck={false}
          required
        />
      </label>
      {problem && (
        <p className="search__connect-problem" role="alert">
          {problem}
        </p>
      )}
      <button type="submit" className="search__button search__button--primary" disabled={saving || !key.trim()}>
        Save
      </button>
    </form>
  );
}
