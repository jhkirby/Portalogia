// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

/**
 * Hardens an assembled Windows app folder (SEC-006), as build.ps1's last step before signing:
 *
 * 1. Packs `resources\app` into `resources\app.asar`, leaving native code outside it (`app.asar.unpacked`), since a
 *    `.node` file or a helper program can't be loaded from inside an archive.
 * 2. Writes the archive's header hash into the executable (an `INTEGRITY` / `ELECTRONASAR` resource, as Electron's
 *    own packager does), so a changed archive stops the app from starting.
 * 3. Sets Electron's fuses: no `RunAsNode`, no `NODE_OPTIONS`, no `--inspect`, no extra `file://` rights; cookies
 *    encrypted; the app loaded only from the checked archive.
 *
 * Usage: node scripts/windows/harden.mjs <app folder> <executable name>
 * Prints the fuses as read back from the executable, so a run that didn't take is seen.
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createPackageWithOptions, getRawHeader } from '@electron/asar';
import { flipFuses, FuseV1Options, FuseVersion, getCurrentFuseWire } from '@electron/fuses';
import { NtExecutable, NtExecutableResource, Resource } from 'resedit';

const [appDir, exeName] = process.argv.slice(2);
if (!appDir || !exeName) {
  console.error('Usage: node harden.mjs <app folder> <executable name>');
  process.exit(2);
}

const exePath = join(appDir, exeName);
const sourceDir = join(appDir, 'resources', 'app');
const asarPath = join(appDir, 'resources', 'app.asar');
/** The archive's name as the executable's resource gives it: relative to the app folder, Windows separators. */
const ASAR_KEY = 'resources\\app.asar';

/** What the app has outside the archive: native modules, and node-pty's helper programs and DLLs it starts. */
const UNPACK = '{*.node,*.dll,*.exe}';
const UNPACK_DIRS = '**/node_modules/node-pty/**';

function step(message) {
  console.log(`==> ${message}`);
}

// ── 1. Pack ─────────────────────────────────────────────────────────────

if (!existsSync(exePath) || !existsSync(sourceDir)) {
  throw new Error(`Expected ${exePath} and ${sourceDir}: run this on a freshly assembled app folder.`);
}
step('Packing resources\\app into app.asar');
await createPackageWithOptions(sourceDir, asarPath, { unpack: UNPACK, unpackDir: UNPACK_DIRS });
// OnlyLoadAppFromAsar ignores the folder anyway; it's removed so a reader isn't misled by a copy that isn't used.
// Retried: a sync client or virus scanner can hold a just-written file for a moment.
rmSync(sourceDir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });

// ── 2. Integrity ────────────────────────────────────────────────────────

step('Embedding the archive hash in the executable');
const { headerString } = getRawHeader(asarPath);
const hash = createHash('sha256').update(headerString).digest('hex');
const exe = NtExecutable.from(readFileSync(exePath));
const resources = NtExecutableResource.from(exe);
const [language] = Resource.VersionInfo.fromEntries(resources.entries)[0]?.getAllLanguagesForStringValues() ?? [];
if (!language) {
  throw new Error('Could not read the executable’s version resource, which the hash resource takes its language from.');
}
// Any hash from an earlier run of this script is replaced, not left beside the new one.
resources.entries = resources.entries.filter((entry) => !(entry.type === 'INTEGRITY' && entry.id === 'ELECTRONASAR'));
const integrity = Buffer.from(JSON.stringify([{ file: ASAR_KEY, alg: 'SHA256', value: hash }]), 'utf-8');
resources.entries.push({
  type: 'INTEGRITY',
  id: 'ELECTRONASAR',
  bin: integrity.buffer.slice(integrity.byteOffset, integrity.byteOffset + integrity.length),
  lang: language.lang,
  codepage: language.codepage,
});
resources.outputResource(exe);
writeFileSync(exePath, Buffer.from(exe.generate()));

// ── 3. Fuses ────────────────────────────────────────────────────────────

step('Setting Electron fuses');
await flipFuses(exePath, {
  version: FuseVersion.V1,
  // JavaScript code blocks run in a utility process instead (MarkdownCodeRunner).
  [FuseV1Options.RunAsNode]: false,
  [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
  [FuseV1Options.EnableNodeCliInspectArguments]: false,
  // Pages opened from the computer are served from their own folder (LocalPageFolders), not as file:.
  [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
  // Signs every site out once, the first time an encrypted build runs on an existing profile.
  [FuseV1Options.EnableCookieEncryption]: true,
  [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
  [FuseV1Options.OnlyLoadAppFromAsar]: true,
});

const wire = await getCurrentFuseWire(exePath);
const shown = Object.fromEntries(
  Object.entries(wire)
    .filter(([key]) => key !== 'version')
    .map(([key, value]) => [FuseV1Options[key] ?? key, value === '1'.charCodeAt(0) ? 'on' : value === '0'.charCodeAt(0) ? 'off' : 'removed']),
);
console.log(JSON.stringify({ asar: ASAR_KEY, sha256: hash, fuses: shown }, null, 2));
