// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import type { SecretBoxKind, SecretState, SecretUpdateResult } from '@shared/ipc-contract';
import { isSamePage, secretSourceOf } from '@shared/secrets';
import {
  DEFAULT_KDF,
  deriveSealKey,
  forgetSealKey,
  newSealKey,
  openWithPassword,
  seal,
  sealSchema,
  type KdfParams,
  type Seal,
  type SealKey,
} from './PasswordSeal';

/**
 * Encrypts and decrypts the secrets file. Electron's `safeStorage` in the app
 * (on Windows, DPAPI: readable only by the same user on the same computer);
 * injectable so the store can be tested without Electron.
 */
export interface SecretCipher {
  /** Whether encryption can be used at all right now. */
  isAvailable(): boolean;
  encrypt(plainText: string): Buffer;
  /** Throws if the data can't be decrypted (another user's, or damaged). */
  decrypt(data: Buffer): string;
}

/**
 * The file on disk: the whole list, encrypted as one. Version 1 is the list under DPAPI alone; version 2 (a password
 * is set, SEC-014) is the list sealed with the password (`PasswordSeal`), and the seal under DPAPI. Its shape is
 * checked on every read — the file is untrusted input.
 */
const secretFileSchema = z.object({
  version: z.union([z.literal(1), z.literal(2)]),
  data: z.string(),
});

/**
 * A change refused because the secrets are locked (SEC-014). Checked before anything else: while locked the store holds
 * no secrets, so the other answers ("no longer exists", "can't be saved on this computer") would be untrue.
 */
const LOCKED_RESULT: SecretUpdateResult = { ok: false, field: 'secret', message: 'Secrets are locked: unlock them to make changes' };

/** The list inside, once decrypted. */
const secretListSchema = z.array(
  z.object({
    id: z.string().min(1),
    name: z.string(),
    source: z.string().min(1),
    element: z.string(),
    secret: z.string(),
    // Files saved before filling could be switched off have no flag: every secret in them was filled.
    fill: z.boolean().default(true),
    // Likewise: a secret saved before box kinds were kept learns its kind at its next fill.
    box: z.enum(['password', 'text']).nullable().default(null),
  }),
);

/**
 * The saved secrets — usernames and passwords for filling in on websites —
 * kept encrypted in the app's user-data directory. Loaded once at
 * construction and kept in memory thereafter; every change re-writes the
 * whole file, as `BookmarkStore` does, through a temporary file so a crash
 * mid-write never leaves half of one.
 *
 * Nothing is ever written in the clear. Where encryption isn't available, or
 * the file there can't be decrypted (it belongs to another user, or is
 * damaged), the store holds nothing and refuses to save, rather than
 * overwriting a file it couldn't read.
 *
 * With a password set (SEC-014), the store starts locked: it holds no secrets, so there's nothing to list or fill,
 * and refuses every change until `unlock` is given the password. Unlocked, it keeps the derived key in memory to seal
 * each save; `lock` forgets the key and the secrets again.
 */
export class SecretStore {
  private secrets: SecretState[] = [];
  /** Whether saving is allowed: encryption works, and any file already there was read. */
  private writable = false;
  /** The password seal read from the file, while it's locked; `null` when no password is set. */
  private sealed: Seal | null = null;
  /** The key derived from the password, while unlocked; `null` when locked or no password is set. */
  private key: SealKey | null = null;

  /**
   * @param filePath Where to read/write the encrypted secrets file.
   * @param cipher How it's encrypted (`safeStorage` in the app).
   * @param kdf scrypt's cost for a new password (`DEFAULT_KDF`; cheaper in tests). An existing seal is always
   *   opened with the settings it was made with.
   */
  public constructor(
    private readonly filePath: string,
    private readonly cipher: SecretCipher,
    private readonly kdf: KdfParams = DEFAULT_KDF,
  ) {
    this.load();
  }

  /**
   * @returns Whether secrets can be saved: not without encryption, nor over a file that couldn't be read, nor while
   *   locked.
   */
  public canSave(): boolean {
    return this.writable && !this.isLocked();
  }

  /** @returns Whether the secrets are sealed with a password (whether or not they're unlocked now). */
  public hasPassword(): boolean {
    return this.sealed !== null || this.key !== null;
  }

  /** @returns Whether a password is set and hasn't been given since the store was made or last locked. */
  public isLocked(): boolean {
    return this.sealed !== null && this.key === null;
  }

  /**
   * Opens the secrets with the password. Takes about half a second (scrypt), on another thread.
   * @param password The password.
   * @returns Whether they're unlocked now: `true` too when no password is set or they already were, `false` for a
   *   wrong password.
   */
  public async unlock(password: string): Promise<boolean> {
    const sealed = this.sealed;
    if (!sealed || this.key) {
      return true;
    }
    const opened = await openWithPassword(password, sealed);
    if (!opened) {
      return false;
    }
    if (this.sealed !== sealed || this.key) {
      // Locked and unlocked again, or unlocked by another call, while this one was deriving: keep that one's key.
      forgetSealKey(opened.key);
      return this.key !== null;
    }
    try {
      this.secrets = secretListSchema.parse(JSON.parse(opened.text));
    } catch (error) {
      forgetSealKey(opened.key);
      console.error('[SecretStore] the unlocked secrets file is not a list of secrets; not saving over it:', error);
      this.writable = false;
      return false;
    }
    this.key = opened.key;
    return true;
  }

  /**
   * Forgets the key and the secrets; they stay on disk, sealed, until `unlock`. A no-op without a password.
   */
  public lock(): void {
    if (!this.key) {
      return;
    }
    // The same list the file holds (every change is saved before it's kept), sealed again to unlock with.
    const sealed = seal(this.key, JSON.stringify(this.secrets));
    forgetSealKey(this.key);
    this.key = null;
    this.secrets = [];
    this.sealed = sealed;
  }

  /**
   * Seals the secrets with a new password, or replaces the one they have: the store must be unlocked (or have no
   * password yet). Every save after it is sealed with the new one; the old one no longer opens them.
   * @param password The new password; must not be empty. Any further rules for it are the caller's.
   * @returns Whether it was saved.
   */
  public async setPassword(password: string): Promise<boolean> {
    if (password.length === 0 || !this.canSave()) {
      return false;
    }
    const key = await newSealKey(password, this.kdf);
    if (!this.canSave() || !this.commit(this.secrets, key)) {
      forgetSealKey(key);
      return false;
    }
    if (this.key) {
      forgetSealKey(this.key);
    }
    this.key = key;
    this.sealed = null;
    return true;
  }

  /**
   * Checks a password without changing anything: whether it's the one the secrets are sealed with, locked or not
   * (Change password asks for the current one while they're unlocked).
   * @param password The password to check.
   * @returns `true` only when a password is set and this is it.
   */
  public async verifyPassword(password: string): Promise<boolean> {
    if (this.key) {
      const { salt, params } = this.key;
      const candidate = await deriveSealKey(password, salt, params);
      const same = this.key !== null && candidate.key.length === this.key.key.length && timingSafeEqual(candidate.key, this.key.key);
      forgetSealKey(candidate);
      return same;
    }
    if (!this.sealed) {
      return false;
    }
    const opened = await openWithPassword(password, this.sealed);
    if (!opened) {
      return false;
    }
    forgetSealKey(opened.key);
    return true;
  }


  /**
   * Takes the password off: the secrets go back to DPAPI alone. The store must be unlocked.
   * @returns Whether it was saved.
   */
  public removePassword(): boolean {
    if (!this.key || !this.canSave() || !this.commit(this.secrets, null)) {
      return false;
    }
    forgetSealKey(this.key);
    this.key = null;
    this.sealed = null;
    return true;
  }

  /** @returns Every saved secret, in the order they were saved. */
  public list(): readonly SecretState[] {
    return this.secrets;
  }

  /** @returns The secret with this id, if there is one. */
  public find(id: string): SecretState | undefined {
    return this.secrets.find((secret) => secret.id === id);
  }

  /**
   * The secrets to fill into a page (SEC-005): those saved for that very page — same origin and path — less any whose
   * filling is switched off.
   * @param page The page's source (origin and path, as `secretSourceOf` keeps it).
   */
  public forPage(page: string): readonly SecretState[] {
    return this.secrets.filter((secret) => secret.fill && isSamePage(secret.source, page));
  }

  /**
   * Keeps the kind of box a secret was first filled into; after that, a password stays out of every other kind.
   * @returns Whether it was kept: `false` if the secret doesn't exist or already has a kind.
   */
  public learnBox(id: string, box: SecretBoxKind): boolean {
    const existing = this.find(id);
    if (!existing || existing.box !== null) {
      return false;
    }
    return this.commit(this.secrets.map((candidate) => (candidate.id === id ? { ...existing, box } : candidate)));
  }

  /**
   * Renames a secret, points it at another page and/or changes its value —
   * a Secrets tab's edit.
   * @param id The secret.
   * @param name Its new name; must not be blank.
   * @param source Its new page; must be an http(s) address (kept as origin and path).
   * @param secret Its new value; must not be empty.
   * @returns Whether it was kept, or the field refused and why.
   */
  public update(id: string, name: string, source: string, secret: string): SecretUpdateResult {
    if (this.isLocked()) {
      return LOCKED_RESULT;
    }
    const existing = this.find(id);
    if (!existing) {
      return { ok: false, field: 'name', message: 'That secret no longer exists' };
    }
    if (!name.trim()) {
      return { ok: false, field: 'name', message: 'A secret needs a name' };
    }
    const normalized = secretSourceOf(source.trim());
    if (!normalized) {
      return { ok: false, field: 'source', message: 'Needs a web address (http or https)' };
    }
    if (secret.length === 0) {
      return { ok: false, field: 'secret', message: 'A secret can’t be empty' };
    }
    const updated: SecretState = { ...existing, name: name.trim(), source: normalized, secret };
    if (!this.commit(this.secrets.map((candidate) => (candidate.id === id ? updated : candidate)))) {
      return { ok: false, field: 'secret', message: 'Secrets can’t be saved on this computer' };
    }
    return { ok: true };
  }

  /**
   * Keeps a secret typed in by hand on a Secrets tab — all four of its fields,
   * checked as an edit's are, with the element needing to be there too. It's
   * added as its own row: unlike a saved login, it never replaces another.
   * @returns Whether it was kept, or the field refused and why.
   */
  public add(name: string, source: string, element: string, secret: string): SecretUpdateResult {
    if (this.isLocked()) {
      return LOCKED_RESULT;
    }
    if (!name.trim()) {
      return { ok: false, field: 'name', message: 'A secret needs a name' };
    }
    const normalized = secretSourceOf(source.trim());
    if (!normalized) {
      return { ok: false, field: 'source', message: 'Needs a web address (http or https)' };
    }
    if (!element.trim()) {
      return { ok: false, field: 'element', message: 'Needs the element it goes in (a CSS selector)' };
    }
    if (secret.length === 0) {
      return { ok: false, field: 'secret', message: 'A secret can’t be empty' };
    }
    const added: SecretState = { id: randomUUID(), name: name.trim(), source: normalized, element: element.trim(), secret, fill: true, box: null };
    if (!this.commit([...this.secrets, added])) {
      return { ok: false, field: 'secret', message: 'Secrets can’t be saved on this computer' };
    }
    return { ok: true };
  }

  /**
   * Switches a secret's automatic filling on or off; it stays saved either way.
   * @returns Whether it was changed: `false` if it doesn't exist, already was so, or can't be saved.
   */
  public setFill(id: string, fill: boolean): boolean {
    const existing = this.find(id);
    if (!existing || existing.fill === fill) {
      return false;
    }
    return this.commit(this.secrets.map((candidate) => (candidate.id === id ? { ...existing, fill } : candidate)));
  }

  /**
   * Deletes a secret. A no-op if it doesn't exist.
   * @returns Whether anything was deleted.
   */
  public remove(id: string): boolean {
    if (!this.find(id)) {
      return false;
    }
    return this.commit(this.secrets.filter((secret) => secret.id !== id));
  }

  /**
   * Writes a new list and, once it's on disk, keeps it. Nothing changes when it can't be written, or while locked.
   * @param next The list.
   * @param key The password's key to seal it with (the one in use, by default), or `null` for DPAPI alone.
   */
  private commit(next: SecretState[], key: SealKey | null = this.key): boolean {
    if (!this.writable || this.isLocked()) {
      return false;
    }
    try {
      const list = JSON.stringify(next);
      const data = this.cipher.encrypt(key ? JSON.stringify(seal(key, list)) : list).toString('base64');
      const temporary = `${this.filePath}.tmp`;
      writeFileSync(temporary, JSON.stringify({ version: key ? 2 : 1, data }), { mode: 0o600 });
      renameSync(temporary, this.filePath);
    } catch (error) {
      console.error('[SecretStore] could not save secrets:', error);
      return false;
    }
    this.secrets = next;
    return true;
  }

  /** Reads and decrypts the file, if there is one; sets whether saving is allowed. A sealed one stays locked. */
  private load(): void {
    if (!this.cipher.isAvailable()) {
      console.warn('[SecretStore] encryption is unavailable; secrets will not be saved');
      return;
    }
    if (!existsSync(this.filePath)) {
      this.writable = true;
      return;
    }
    try {
      const file = secretFileSchema.parse(JSON.parse(readFileSync(this.filePath, 'utf-8')));
      const plain = this.cipher.decrypt(Buffer.from(file.data, 'base64'));
      if (file.version === 2) {
        this.sealed = sealSchema.parse(JSON.parse(plain));
      } else {
        this.secrets = secretListSchema.parse(JSON.parse(plain));
      }
      this.writable = true;
    } catch (error) {
      // Left as it is on disk: overwriting what couldn't be read would lose it for good.
      console.error('[SecretStore] could not read the secrets file; not saving over it:', error);
    }
  }
}
