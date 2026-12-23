// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePointerGlow } from '../../hooks/usePointerGlow';
import { PortalogiaLogo } from '../icons';
import { Mist } from '../Mist';
import { PasswordBox, SHAKE_MS } from '../PasswordBox';

/** How often, at most, working in the tab is reported to main (it only keeps the secrets from locking as idle). */
const ACTIVITY_EVERY_MS = 5000;

/**
 * What a Secrets tab shows (settings.md, "Secrets tab"): the table while the secrets are unlocked, and an unlock box
 * in their place while they're locked — nothing of the secrets, not even their names, until the password is given.
 * Nothing shows until main has said which, so a locked tab never shows the table for a moment.
 */
export function SecretsLock({ children }: { readonly children: ReactNode }) {
  const [locked, setLocked] = useState<boolean | null>(null);

  useEffect(() => window.portalogiaSecrets.onLockState(setLocked), []);

  // Working in the tab keeps the secrets open (`SecretsLocker`'s idle time).
  useEffect(() => {
    if (locked !== false) {
      return undefined;
    }
    let last = 0;
    const note = (): void => {
      const now = Date.now();
      if (now - last >= ACTIVITY_EVERY_MS) {
        last = now;
        window.portalogiaSecrets.noteActivity();
      }
    };
    window.addEventListener('pointerdown', note, true);
    window.addEventListener('keydown', note, true);
    window.addEventListener('wheel', note, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', note, true);
      window.removeEventListener('keydown', note, true);
      window.removeEventListener('wheel', note, true);
    };
  }, [locked]);

  if (locked === null) {
    return null;
  }
  if (locked) {
    return <SecretsUnlock />;
  }
  return <div className="secrets-lock__open">{children}</div>;
}

/**
 * The unlock box, drawn like the login screen (GateScreen): a panel with drifting mist and the accent glowing around
 * the pointer, the title, the logo, then the password and the wait after several wrong ones.
 */
function SecretsUnlock() {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [waitUntil, setWaitUntil] = useState(0);
  const [now, setNow] = useState(Date.now);
  const panelRef = useRef<HTMLElement>(null);
  usePointerGlow(panelRef);

  useEffect(() => {
    if (waitUntil <= now) {
      return undefined;
    }
    const timer = window.setTimeout(() => setNow(Date.now()), 250);
    return () => window.clearTimeout(timer);
  }, [waitUntil, now]);
  const waiting = Math.max(0, Math.ceil((waitUntil - now) / 1000));

  const submit = async (): Promise<void> => {
    setBusy(true);
    const result = await window.portalogiaSecrets.unlock(value);
    setBusy(false);
    if (result.ok) {
      return;
    }
    // A wrong password only shakes the box and empties it: no words under it, unless the tries are being slowed down.
    setMessage(null);
    setShakeKey((key) => key + 1);
    if (result.retryInMs) {
      setWaitUntil(Date.now() + result.retryInMs);
      setNow(Date.now());
    }
    window.setTimeout(() => setValue(''), SHAKE_MS);
  };

  return (
    <div className="secrets-lock">
      <main ref={panelRef} className="secrets-lock__panel pointer-glow-host">
        <Mist variant="panel" />
        <div className="pointer-glow" aria-hidden="true" />
        <h1 className="secrets-lock__title">Secrets Are Locked</h1>
        <PortalogiaLogo size={216} />
        <PasswordBox
          step="enter"
          value={value}
          onChange={(next) => {
            setValue(next);
            setMessage(null);
          }}
          onSubmit={() => void submit()}
          canSubmit={value !== '' && !busy && waiting === 0}
          busy={busy}
          shakeKey={shakeKey}
          nativeTooltip
        />
        <div className="secrets-lock__under" aria-live="polite">
          {waiting > 0 ? (
            <span className="secrets-lock__message">Too many wrong passwords. Try again in {waiting} s.</span>
          ) : (
            message && <span className="secrets-lock__message">{message}</span>
          )}
        </div>
      </main>
    </div>
  );
}
