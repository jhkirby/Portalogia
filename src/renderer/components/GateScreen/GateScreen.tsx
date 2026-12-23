// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { useEffect, useRef, useState } from 'react';
import type { GateMode } from '@shared/ipc-contract';
import { checkPassword, type PasswordResult } from '@shared/passwordRules';
import { PortalogiaLogo } from '../icons';
import { MetalBackground } from '../MetalBackground';
import { Mist } from '../Mist';
import { usePointerGlow } from '../../hooks/usePointerGlow';
import { PasswordBox, SHAKE_MS, type PasswordStep } from '../PasswordBox';

const MISMATCH = "The passwords didn't match. Start again.";

/**
 * The password screen (settings.md, "Password setup screen"): the whole window, with nothing of the app in it until
 * the password is set or given.
 *
 * - **setup**: one box used twice: *Set Password*, then *Retype Password*. Two that don't match shake the box and go
 *   back to the first step; the first entry is only held until it's compared.
 * - **login** (app login at start) and **lock** (an idle app's cover): one *Enter Password* box. There is no
 *   Forgot password, here or anywhere: a forgotten password is recovered from by deleting `secrets.json` (settings.md).
 *
 * Main does what each step asks, and checks the rules again; once it's done, it closes this window (or removes the
 * cover) itself.
 */
export function GateScreen() {
  const api = window.portalogiaGate;
  const [mode, setMode] = useState<GateMode | null>(null);
  const [step, setStep] = useState<PasswordStep>('set');
  // The two panels glow around the pointer as the sidebars do. The title bar is the window's drag region, which gets
  // no pointer events, so main says where the pointer is on it.
  const titlebarRef = useRef<HTMLElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const [pointerOnTitlebar, setPointerOnTitlebar] = useState(false);
  usePointerGlow(titlebarRef, api.onTitlebarPointerPosition);
  usePointerGlow(panelRef);
  useEffect(() => api.onTitlebarPointer(setPointerOnTitlebar), [api]);
  const [value, setValue] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const [waitUntil, setWaitUntil] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [done, setDone] = useState(false);
  // The first entry, while the second is typed: never in state (so never in React's dev tools), cleared once compared.
  const firstEntry = useRef<string | null>(null);

  useEffect(() => {
    void api.mode().then((initial) => {
      setMode(initial);
      setStep(initial === 'setup' ? 'set' : 'enter');
    });
    return () => {
      firstEntry.current = null;
    };
  }, [api]);

  // '/' puts the cursor back in the box once Escape has taken it out, as '/' finds the search box elsewhere in the app.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== '/' || event.ctrlKey || event.altKey || event.metaKey) {
        return;
      }
      const input = panelRef.current?.querySelector<HTMLInputElement>('.password-box__input');
      if (!input || document.activeElement === input) {
        return;
      }
      event.preventDefault();
      input.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // The countdown after several wrong passwords.
  useEffect(() => {
    if (waitUntil <= now) {
      return undefined;
    }
    const timer = window.setTimeout(() => setNow(Date.now()), 250);
    return () => window.clearTimeout(timer);
  }, [waitUntil, now]);

  const waiting = Math.max(0, Math.ceil((waitUntil - now) / 1000));
  const valid = checkPassword(value).valid;
  // Retyped, → waits until it matches the first entry (held in a ref, read again on each keystroke's render).
  const matches = value !== '' && value === firstEntry.current;
  const canSubmit =
    !busy && !done && (step === 'retype' ? matches : step === 'enter' ? value !== '' && waiting === 0 : valid);

  const shake = (): void => setShakeKey((key) => key + 1);

  const startOver = (text: string | null): void => {
    firstEntry.current = null;
    setValue('');
    setStep('set');
    setMessage(text);
  };

  const finish = (result: PasswordResult): void => {
    if (result.ok) {
      setDone(true);
      setMessage(null);
      return;
    }
    // A wrong password only shakes the box and empties it: no words under it, unless the tries are being slowed down.
    shake();
    setMessage(null);
    if (result.retryInMs) {
      setWaitUntil(Date.now() + result.retryInMs);
      setNow(Date.now());
    }
    window.setTimeout(() => setValue(''), SHAKE_MS);
  };

  // Two that don't match: a shake, then back to the first step, saying so.
  const mismatch = (): void => {
    firstEntry.current = null;
    shake();
    window.setTimeout(() => startOver(MISMATCH), SHAKE_MS);
  };

  const submit = async (): Promise<void> => {
    if (!canSubmit) {
      return;
    }
    if (step === 'set') {
      firstEntry.current = value;
      setValue('');
      setMessage(null);
      setStep('retype');
      return;
    }
    if (step === 'retype') {
      const first = firstEntry.current;
      firstEntry.current = null;
      if (first !== value) {
        mismatch();
        return;
      }
      setBusy(true);
      const result = await api.setPassword(value);
      setBusy(false);
      if (!result.ok) {
        startOver(result.message);
        shake();
        return;
      }
      finish(result);
      return;
    }
    setBusy(true);
    const result = await api.unlock(value);
    setBusy(false);
    finish(result);
  };

  return (
    <div className={`gate${done ? ' gate--done' : ''}`}>
      <MetalBackground />
      <header
        ref={titlebarRef}
        className={`gate__titlebar gate__surface pointer-glow-host${pointerOnTitlebar ? ' pointer-glow-host--pointer-inside gate__titlebar--pointer-inside' : ''}`}
      >
        {/* Mist drifting along it, then the accent glowing around the pointer, under its buttons. */}
        <Mist variant="row" />
        <div className="pointer-glow" aria-hidden="true" />
        <div className="window-controls">
          <button
            type="button"
            className="window-controls__button hover-glow"
            aria-label="Minimize"
            onClick={() => api.minimize()}
          >
            <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
              <path d="M0 5H10" stroke="currentColor" strokeWidth="1" />
            </svg>
          </button>
          <button
            type="button"
            className="window-controls__button window-controls__button--close hover-glow"
            aria-label="Close"
            onClick={() => api.close()}
          >
            <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
              <path d="M0 0L10 10M10 0L0 10" stroke="currentColor" strokeWidth="1" />
            </svg>
          </button>
        </div>
      </header>
      <main ref={panelRef} className="gate__panel gate__surface pointer-glow-host">
        <Mist variant="panel" />
        <div className="pointer-glow" aria-hidden="true" />
        {/* Nothing until main has said which screen this is. */}
        {mode !== null && (
          <>
            <h1 className="gate__name">Portalogia</h1>
            <PortalogiaLogo size={216} />
            <PasswordBox
              step={step}
              value={value}
              onChange={(next) => {
                setValue(next);
                if (message && step !== 'retype') {
                  setMessage(null);
                }
              }}
              onSubmit={() => void submit()}
              canSubmit={canSubmit}
              // Enter on a retyped password that doesn't match still checks it: the way back to the first step.
              onBack={step === 'retype' && !done ? () => startOver(null) : undefined}
              onBlockedEnter={step === 'retype' && value !== '' && !busy && !done ? mismatch : undefined}
              busy={busy || done}
              shakeKey={shakeKey}
              nativeTooltip
            />
            <div className="gate__under" aria-live="polite">
              {waiting > 0 ? (
                <span className="gate__message">Too many wrong passwords. Try again in {waiting} s.</span>
              ) : (
                message && <span className="gate__message">{message}</span>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
