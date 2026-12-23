// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

/** The app password's rules (settings.md, Security): 8 to 30 characters, no spaces, anything else allowed. */
export const MIN_PASSWORD_CHARS = 8;
export const MAX_PASSWORD_CHARS = 30;

/** A rule a password misses. */
export type PasswordRule = 'min' | 'max' | 'spaces';

/** What `checkPassword` finds. */
export interface PasswordCheck {
  readonly valid: boolean;
  /** The rules it misses, in the order they're listed to the user. */
  readonly missed: readonly PasswordRule[];
}

/**
 * How many characters a password has, as the user sees them: by code point, so a letter outside the Basic
 * Multilingual Plane (an emoji, many CJK extension letters) counts once, not as its two UTF-16 halves.
 * @param text The password.
 */
export function passwordLength(text: string): number {
  return [...text].length;
}

/**
 * Checks a password against the rules. Checked in the page as it's typed (the box's ✓ / ×) and again in main, which
 * never trusts the page's answer.
 * @param text The password.
 */
export function checkPassword(text: string): PasswordCheck {
  const length = passwordLength(text);
  const missed: PasswordRule[] = [];
  if (length < MIN_PASSWORD_CHARS) {
    missed.push('min');
  }
  if (length > MAX_PASSWORD_CHARS) {
    missed.push('max');
  }
  // Any white space: a tab, a no-break space or an ideographic space would be as invisible as a space.
  if (/\s/u.test(text)) {
    missed.push('spaces');
  }
  return { valid: missed.length === 0, missed };
}

const RULE_MESSAGES: Readonly<Record<PasswordRule, string>> = {
  min: `At least ${MIN_PASSWORD_CHARS} characters`,
  max: `At most ${MAX_PASSWORD_CHARS} characters`,
  spaces: 'No spaces',
};

/**
 * The box's tooltip: which rules are missed, or that it's valid.
 * @param check What `checkPassword` found.
 */
export function ruleMessage(check: PasswordCheck): string {
  return check.valid ? 'Valid password' : check.missed.map((rule) => RULE_MESSAGES[rule]).join(' · ');
}

/**
 * Cuts a password down to the longest allowed, by code point (a `maxLength` attribute counts UTF-16 units, so it
 * would let 15 emoji through as "30" and cut one in half).
 * @param text What was typed.
 */
export function clampPassword(text: string): string {
  const characters = [...text];
  return characters.length > MAX_PASSWORD_CHARS ? characters.slice(0, MAX_PASSWORD_CHARS).join('') : text;
}

/** The answer to setting, changing or giving the password. */
export type PasswordResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      /** What to tell the user. */
      readonly message: string;
      /** After several wrong guesses: how long until another try is taken. */
      readonly retryInMs?: number;
    };

/** Whether a password is set, and whether the secrets are locked now. */
export interface PasswordState {
  readonly hasPassword: boolean;
  readonly locked: boolean;
}
