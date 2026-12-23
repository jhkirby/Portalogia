// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto';
import { z } from 'zod';

/**
 * Encryption by a password (SEC-014): a key derived from the password with scrypt, and AES-256-GCM with it. The
 * secrets file is sealed this way inside its DPAPI layer, so a program running as the same Windows user — which DPAPI
 * lets through without asking — still can't read the secrets without the password.
 *
 * GCM's tag doubles as the password check: a wrong password opens nothing, and no separate check value is kept that a
 * guess could be tried against more cheaply than scrypt.
 */

/** scrypt's cost settings, kept with each seal so it can be opened with the ones it was made with. */
export interface KdfParams {
  /** CPU and memory cost: a power of two. */
  readonly N: number;
  /** Block size. */
  readonly r: number;
  /** Parallelism. */
  readonly p: number;
}

/**
 * The cost new seals are made with: 128 MiB and about half a second per guess on a current desktop (OWASP's scrypt
 * guidance is N=2^17, r=8, p=1).
 */
export const DEFAULT_KDF: KdfParams = { N: 2 ** 17, r: 8, p: 1 };

/** The most a seal read from disk may ask for, so a damaged or crafted file can't make an unlock take minutes or gigabytes. */
const MAX_N = 2 ** 20;
const MAX_R = 16;
const MAX_P = 4;

const SALT_BYTES = 16;
const IV_BYTES = 12;
const KEY_BYTES = 32;

/** Bound into every seal, so a seal can't be passed off as some other kind of data, or another version's. */
const ASSOCIATED_DATA = Buffer.from('portalogia-secrets-seal-v1', 'utf-8');

/** A seal, as kept on disk (inside the DPAPI layer). Checked on every read: the file is untrusted input. */
export const sealSchema = z.object({
  kdf: z.object({
    name: z.literal('scrypt'),
    N: z
      .number()
      .int()
      .min(2)
      .max(MAX_N)
      .refine((n) => (n & (n - 1)) === 0, 'N must be a power of two'),
    r: z.number().int().min(1).max(MAX_R),
    p: z.number().int().min(1).max(MAX_P),
    salt: z.string().min(1),
  }),
  iv: z.string().min(1),
  tag: z.string().min(1),
  data: z.string(),
});

export type Seal = z.infer<typeof sealSchema>;

/** A derived key and the settings it was derived with: what an unlocked store keeps in memory, never on disk. */
export interface SealKey {
  readonly key: Buffer;
  readonly salt: Buffer;
  readonly params: KdfParams;
}

/**
 * Derives the key for a password.
 * @param password The password, as typed.
 * @param salt The salt: a fresh random one for a new password (`newSealKey`), the seal's own to open one.
 * @param params scrypt's cost.
 * @returns The key, with its salt and settings.
 */
export function deriveSealKey(password: string, salt: Buffer, params: KdfParams): Promise<SealKey> {
  // Above scrypt's 32 MiB default: it needs 128·N·r bytes, and a little more.
  const maxmem = 256 * params.N * params.r;
  return new Promise((resolve, reject) => {
    scrypt(password.normalize('NFC'), salt, KEY_BYTES, { ...params, maxmem }, (error, key) => {
      if (error) {
        reject(error);
      } else {
        resolve({ key, salt, params });
      }
    });
  });
}

/**
 * A key for a new password, with a fresh salt.
 * @param password The new password.
 * @param params scrypt's cost (`DEFAULT_KDF`, or a cheaper one in tests).
 */
export function newSealKey(password: string, params: KdfParams = DEFAULT_KDF): Promise<SealKey> {
  return deriveSealKey(password, randomBytes(SALT_BYTES), params);
}

/**
 * Encrypts text with a key. Each seal has its own random IV, so one key can make many.
 * @param sealKey The key.
 * @param plainText What to encrypt.
 * @returns The seal.
 */
export function seal(sealKey: SealKey, plainText: string): Seal {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', sealKey.key, iv);
  cipher.setAAD(ASSOCIATED_DATA);
  const data = Buffer.concat([cipher.update(plainText, 'utf-8'), cipher.final()]);
  return {
    kdf: { name: 'scrypt', ...sealKey.params, salt: sealKey.salt.toString('base64') },
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  };
}

/**
 * Opens a seal with a password: derives its key from the seal's own salt and settings.
 * @param password The password.
 * @param sealed The seal.
 * @returns The text, and the key (kept to seal the next save without asking again), or `null` for a wrong password
 *   or a seal that was changed.
 */
export async function openWithPassword(password: string, sealed: Seal): Promise<{ text: string; key: SealKey } | null> {
  const { N, r, p, salt } = sealed.kdf;
  const key = await deriveSealKey(password, Buffer.from(salt, 'base64'), { N, r, p });
  const text = openWithKey(key, sealed);
  if (text === null) {
    forgetSealKey(key);
    return null;
  }
  return { text, key };
}

/**
 * Opens a seal with a key already derived.
 * @returns The text, or `null` if the key is wrong or the seal was changed.
 */
export function openWithKey(sealKey: SealKey, sealed: Seal): string | null {
  try {
    const decipher = createDecipheriv('aes-256-gcm', sealKey.key, Buffer.from(sealed.iv, 'base64'));
    decipher.setAAD(ASSOCIATED_DATA);
    decipher.setAuthTag(Buffer.from(sealed.tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(sealed.data, 'base64')), decipher.final()]).toString('utf-8');
  } catch {
    return null;
  }
}

/** Overwrites a key in memory once it's no longer needed (the garbage collector may have copies; this is best effort). */
export function forgetSealKey(sealKey: SealKey): void {
  sealKey.key.fill(0);
}
