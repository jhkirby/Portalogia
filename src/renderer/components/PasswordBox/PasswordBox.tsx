// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type SyntheticEvent,
} from 'react';
import { checkPassword, clampPassword, MAX_PASSWORD_CHARS, passwordLength, ruleMessage } from '@shared/passwordRules';
import { FadeSwap } from '../FadeSwap';
import { ArrowLeftIcon, ArrowRightIcon, EyeIcon, EyeOffIcon } from '../icons';

/** Which password the box asks for. */
export type PasswordStep = 'enter' | 'set' | 'new' | 'retype';

/** The box's prompt for each step: the only thing that says what it wants (it has no title above it). */
export const PASSWORD_PROMPTS: Readonly<Record<PasswordStep, string>> = {
  enter: 'Enter Password',
  set: 'Set Password',
  new: 'New Password',
  retype: 'Retype Password',
};

/**
 * A new password with its white space dropped as it's typed: it may not have any (settings.md, Security), so a space
 * key does nothing there. A password being given or retyped takes whatever is typed, so those boxes don't tell anyone
 * trying passwords which characters a password can't hold.
 */
function withoutSpaces(text: string): string {
  return text.replace(/\s/gu, '');
}

/** How long the shake after a wrong or mismatched entry lasts. Must match password-box.css. */
export const SHAKE_MS = 420;

interface PasswordBoxProps {
  readonly step: PasswordStep;
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** Enter, or the → button. Only called when `canSubmit`. */
  readonly onSubmit: () => void;
  /** Whether Enter / → do anything now (a valid password, nothing pending). */
  readonly canSubmit: boolean;
  /**
   * Enter while → can't be pressed: a retyped password that doesn't match yet, where Enter still checks it, shaking
   * the box and going back to the first step, so there's a way back to it.
   */
  readonly onBlockedEnter?: (() => void) | undefined;
  /**
   * Back to the first step: given, a ← button stands in place of → while → can't be pressed (a retyped password that
   * doesn't match yet).
   */
  readonly onBack?: (() => void) | undefined;
  /** While main checks it: the box can't be typed in or sent again. */
  readonly busy?: boolean;
  /** Bumped to shake the box once (a wrong password, two that don't match). */
  readonly shakeKey?: number;
  readonly autoFocus?: boolean;
  /**
   * Whether the → button's tooltip (the rule a new password misses) is the system's own: on a page with no chrome
   * tooltip overlay to draw it (the password screen, a Secrets tab). The chrome's own tooltip is used otherwise.
   */
  readonly nativeTooltip?: boolean;
}

/**
 * The one box every password is typed into (settings.md, "The password box"): the setup screen, the login screen,
 * a Secrets tab's unlock box and Change password.
 *
 * - No title: an italic prompt inside it says what it wants ("Set Password", "Retype Password"…), and changes by
 *   fading as the step moves on. Its accessible name is the same prompt.
 * - The → button, an arrow in a circle, is dimmed and can't be pressed until what's typed can be sent; for a new
 *   password ("Set Password", "New Password") that means valid, and the rule it misses is the button's tooltip.
 * - Where the step has a way back (a retyped password), a ← button stands in place of → until → can be pressed.
 * - For a new password, a count of the characters out of the most allowed sits left of the eye. The count and the eye
 *   show only while the pointer is over the box or it has focus.
 * - Nothing can be copied out of it, pasted into it, or dragged in or out, by keys, the right-click menu or the
 *   mouse; the eye button shows or hides what's typed, one click to each, and what it shows can't be selected.
 * - It takes at most 30 characters, counted as the user sees them (`clampPassword`). A new password's box takes no
 *   white space at all; the others take it, so they give away nothing of the rules.
 */
export function PasswordBox({
  step,
  value,
  onChange,
  onSubmit,
  canSubmit,
  onBlockedEnter,
  onBack,
  busy = false,
  shakeKey = 0,
  autoFocus = true,
  nativeTooltip = false,
}: PasswordBoxProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [revealed, setRevealed] = useState(false);
  const [shaking, setShaking] = useState(false);
  const prompt = PASSWORD_PROMPTS[step];
  const showsValidity = step === 'set' || step === 'new';
  const check = checkPassword(value);
  // A disabled button gets no pointer events, so the tooltip is on a wrapper round it.
  const submitHint = showsValidity && !check.valid ? ruleMessage(check) : undefined;

  // Each new step starts with the cursor in the box, as the first one does.
  useEffect(() => {
    if (autoFocus) {
      inputRef.current?.focus();
    }
  }, [step, autoFocus]);

  useEffect(() => {
    if (shakeKey === 0) {
      return undefined;
    }
    setShaking(true);
    const timer = window.setTimeout(() => setShaking(false), SHAKE_MS);
    return () => window.clearTimeout(timer);
  }, [shakeKey]);

  // Each step starts hidden: one shown with the eye mustn't leave the next password showing.
  useEffect(() => setRevealed(false), [step]);

  const refuse = (event: SyntheticEvent): void => {
    event.preventDefault();
  };
  const refuseClipboard = (event: ClipboardEvent<HTMLInputElement>): void => {
    event.preventDefault();
    event.clipboardData.clearData();
  };
  const refuseDrag = (event: DragEvent<HTMLInputElement>): void => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'none';
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    const key = event.key.toLowerCase();
    const command = event.ctrlKey || event.metaKey;
    // Copy, cut and paste by every key Windows has for them; the events above catch anything that slips past.
    if (
      (command && (key === 'c' || key === 'x' || key === 'v' || key === 'insert')) ||
      (event.shiftKey && (key === 'insert' || key === 'delete'))
    ) {
      event.preventDefault();
      return;
    }
    // Escape takes the cursor out of the box, as it does in the app's other fields.
    if (event.key === 'Escape') {
      event.preventDefault();
      event.currentTarget.blur();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (canSubmit && !busy) {
        onSubmit();
      } else if (!busy) {
        onBlockedEnter?.();
      }
    }
  };

  return (
    <div className={`password-box${shaking ? ' password-box--shake' : ''}`}>
      <div className="password-box__field">
        <input
          ref={inputRef}
          className="password-box__input"
          type={revealed ? 'text' : 'password'}
          value={value}
          aria-label={prompt}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          disabled={busy}
          onChange={(event) =>
            onChange(clampPassword(showsValidity ? withoutSpaces(event.target.value) : event.target.value))
          }
          onKeyDown={handleKeyDown}
          onCopy={refuseClipboard}
          onCut={refuseClipboard}
          onPaste={refuseClipboard}
          onDrop={refuseDrag}
          onDragOver={refuseDrag}
          onDragStart={refuseDrag}
          onContextMenu={refuse}
          onSelect={revealed ? (event) => event.currentTarget.setSelectionRange(value.length, value.length) : undefined}
        />
        {value === '' && <FadeSwap className="password-box__prompt" text={prompt} />}
        {showsValidity && (
          <span className="password-box__count password-box__on-hover" aria-hidden="true">
            {passwordLength(value)}/{MAX_PASSWORD_CHARS}
          </span>
        )}
        <button
          type="button"
          className="password-box__icon-button password-box__on-hover hover-glow"
          aria-label={revealed ? 'Hide password' : 'Show password'}
          aria-pressed={revealed}
          tabIndex={-1}
          // Kept from taking the focus, so the cursor stays in the box.
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => setRevealed((shown) => !shown)}
          onContextMenu={refuse}
        >
          {revealed ? <EyeOffIcon /> : <EyeIcon />}
        </button>
        <span
          className={`password-box__submit-wrap${submitHint && !nativeTooltip ? ' chrome-tooltip' : ''}`}
          data-tooltip={nativeTooltip ? undefined : submitHint}
          title={nativeTooltip ? submitHint : undefined}
        >
          {onBack && !canSubmit && !busy ? (
            <button
              type="button"
              className="password-box__icon-button password-box__submit hover-glow"
              aria-label="Back to Set Password"
              title={nativeTooltip ? 'Back' : undefined}
              // Kept from taking the focus, as the eye is.
              onPointerDown={(event) => event.preventDefault()}
              onClick={onBack}
            >
              <ArrowLeftIcon />
            </button>
          ) : (
            <button
              type="button"
              className="password-box__icon-button password-box__submit hover-glow"
              aria-label="Continue"
              aria-description={submitHint}
              disabled={!canSubmit || busy}
              onClick={onSubmit}
            >
              <ArrowRightIcon />
            </button>
          )}
        </span>
      </div>
    </div>
  );
}
