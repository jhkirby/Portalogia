// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { checkPassword, ruleMessage, type PasswordResult, type PasswordState } from '@shared/passwordRules';
import type { SecretStore } from '../browser/SecretStore';

/** Wrong guesses allowed in a row before each further one has to wait. */
export const FREE_GUESSES = 3;
/** The first wait, doubled for each further wrong guess. */
const FIRST_WAIT_MS = 1000;
/** The longest wait. */
const MAX_WAIT_MS = 30_000;

/**
 * The app password (settings.md, Security), over the secrets it seals (`SecretStore`, SEC-014). Every rule is checked
 * here in main, whatever the page that sent it already checked. Wrong guesses are slowed down: after
 * `FREE_GUESSES` in a row, each further one waits 1 s, 2 s, 4 s … up to 30 s, and a guess sent during the wait isn't
 * tried at all. The wait is shared by every place the password is typed (the login screen, a Secrets tab, Change
 * password), so moving between them doesn't reset it. Nothing here logs or keeps a password.
 */
export class PasswordService {
  private failures = 0;
  private waitUntil = 0;
  private readonly listeners = new Set<(state: PasswordState) => void>();

  /**
   * @param store The secrets the password seals.
   * @param now The clock (injected so tests needn't wait).
   */
  public constructor(
    private readonly store: SecretStore,
    private readonly now: () => number = Date.now,
  ) {}

  /** @returns Whether a password is set, and whether the secrets are locked. */
  public state(): PasswordState {
    return { hasPassword: this.store.hasPassword(), locked: this.store.isLocked() };
  }

  /**
   * @param listener Called whenever the password is set, changed or erased, or the secrets lock or unlock.
   * @returns A function that stops it.
   */
  public onStateChanged(listener: (state: PasswordState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Sets the first password (the setup screen). Refused once one exists: changing it asks for the current one.
   * @param password The new password, already typed twice by the user.
   */
  public async set(password: string): Promise<PasswordResult> {
    if (this.store.hasPassword()) {
      return { ok: false, message: 'A password is already set' };
    }
    const check = checkPassword(password);
    if (!check.valid) {
      return { ok: false, message: ruleMessage(check) };
    }
    if (!(await this.store.setPassword(password))) {
      return { ok: false, message: 'The password could not be saved on this computer' };
    }
    this.notify();
    return { ok: true };
  }

  /**
   * Changes the password: the current one first (slowed down like any guess), then the new one's rules.
   * @param current The password now.
   * @param next The new one.
   */
  public async change(current: string, next: string): Promise<PasswordResult> {
    const check = checkPassword(next);
    if (!check.valid) {
      return { ok: false, message: ruleMessage(check) };
    }
    const guess = await this.guess(() => this.store.verifyPassword(current));
    if (!guess.ok) {
      return guess;
    }
    // Changing needs them open: the new password seals what's in memory.
    if (this.store.isLocked() && !(await this.store.unlock(current))) {
      return { ok: false, message: 'The secrets could not be opened' };
    }
    if (!(await this.store.setPassword(next))) {
      return { ok: false, message: 'The new password could not be saved' };
    }
    this.notify();
    return { ok: true };
  }

  /**
   * Unlocks the secrets (the login screen, a Secrets tab's unlock box).
   * @param password The password.
   */
  public async unlock(password: string): Promise<PasswordResult> {
    if (!this.store.hasPassword()) {
      return { ok: false, message: 'No password is set' };
    }
    if (!this.store.isLocked()) {
      return { ok: true };
    }
    const result = await this.guess(() => this.store.unlock(password));
    if (result.ok) {
      this.notify();
    }
    return result;
  }

  /** Locks the secrets again: they stay on disk, sealed, until the password is given. */
  public lock(): void {
    if (this.store.hasPassword() && !this.store.isLocked()) {
      this.store.lock();
      this.notify();
    }
  }

  /**
   * Tries one guess, unless the wait after earlier wrong ones hasn't passed.
   * @param attempt Whether the password is right.
   */
  private async guess(attempt: () => Promise<boolean>): Promise<PasswordResult> {
    const wait = this.waitUntil - this.now();
    if (wait > 0) {
      return { ok: false, message: 'Too many wrong passwords. Try again shortly.', retryInMs: wait };
    }
    if (await attempt()) {
      this.failures = 0;
      this.waitUntil = 0;
      return { ok: true };
    }
    this.failures += 1;
    if (this.failures >= FREE_GUESSES) {
      const delay = Math.min(MAX_WAIT_MS, FIRST_WAIT_MS * 2 ** (this.failures - FREE_GUESSES));
      this.waitUntil = this.now() + delay;
      return { ok: false, message: 'That password is not right', retryInMs: delay };
    }
    return { ok: false, message: 'That password is not right' };
  }

  private notify(): void {
    const state = this.state();
    for (const listener of this.listeners) {
      listener(state);
    }
  }
}
