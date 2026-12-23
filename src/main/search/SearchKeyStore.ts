// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-09

import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import type { SecretCipher } from '../browser/SecretStore';

/** The file on disk: the key, encrypted. Its shape is checked on every read — the file is untrusted input. */
const keyFileSchema = z.object({ version: z.literal(1), data: z.string().min(1) });

/** What a Brave key looks like: a single token of letters, digits and a few separators, nothing that could break a header. */
const apiKeySchema = z
  .string()
  .trim()
  .min(8)
  .max(200)
  .regex(/^[A-Za-z0-9_\-.]+$/);

/**
 * Checks and tidies a key typed into the results page's Connect form.
 * @param raw What was typed.
 * @returns The key, or `null` if it can't be one.
 */
export function normalizeApiKey(raw: unknown): string | null {
  const parsed = apiKeySchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/**
 * The Brave Search API key, kept apart from the user's own Secrets vault (it's the app's, not a website login).
 *
 * Saved keys are encrypted with `safeStorage` (on Windows, DPAPI: readable only by the same user on the same
 * computer) in `search-key.json`; with encryption unavailable, nothing is saved rather than writing the key in the
 * clear. In an unpackaged build a key from the repo's `.env` (`BRAVE_SEARCH_API_KEY`, read when the app runs, never
 * built in) is used when none is saved. The key is only ever read in main: no renderer is given it.
 */
export class SearchKeyStore {
  private saved: string | null;

  /**
   * @param filePath Where the encrypted key lives, or `null` to keep it in memory only (tests).
   * @param cipher How it's encrypted (`safeStorage` in the app).
   * @param envKey A key from `.env` (unpackaged builds only), used when none is saved.
   */
  public constructor(
    private readonly filePath: string | null,
    private readonly cipher: SecretCipher,
    private readonly envKey: string | null = null,
  ) {
    this.saved = this.load();
  }

  private load(): string | null {
    if (this.filePath === null || !existsSync(this.filePath) || !this.cipher.isAvailable()) {
      return null;
    }
    try {
      const parsed = keyFileSchema.safeParse(JSON.parse(readFileSync(this.filePath, 'utf8')));
      if (!parsed.success) {
        return null;
      }
      return normalizeApiKey(this.cipher.decrypt(Buffer.from(parsed.data.data, 'base64')));
    } catch {
      return null;
    }
  }

  /** Whether searches have a key to use. */
  public has(): boolean {
    return this.get() !== null;
  }

  /** The key to send: the saved one, else `.env`'s. Main only. */
  public get(): string | null {
    return this.saved ?? normalizeApiKey(this.envKey);
  }

  /**
   * Saves a key typed into the Connect form, encrypted.
   * @param raw What was typed.
   * @returns Whether it was saved: `false` for something that can't be a key, or when encryption isn't available.
   */
  public set(raw: unknown): boolean {
    const key = normalizeApiKey(raw);
    if (key === null || !this.cipher.isAvailable()) {
      return false;
    }
    if (this.filePath !== null) {
      try {
        const file = { version: 1, data: this.cipher.encrypt(key).toString('base64') };
        const temp = `${this.filePath}.tmp`;
        writeFileSync(temp, JSON.stringify(file), 'utf8');
        renameSync(temp, this.filePath);
      } catch {
        return false;
      }
    }
    this.saved = key;
    return true;
  }

  /** Forgets the saved key (Brave refused it), so the Connect form asks again. `.env`'s is left alone. */
  public clear(): void {
    this.saved = null;
    if (this.filePath !== null) {
      rmSync(this.filePath, { force: true });
    }
  }
}
