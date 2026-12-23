// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

/**
 * The ad blocker's filter lists and script library, pinned and checked (SEC-012), and the engine built from them that
 * ships inside app.asar. The ad-block package fetches these from the `master` branch of Ghostery's repository, which
 * changes all the time and is signed by no one; here they come from one commit instead, each checked against its
 * SHA-256 in resources/adblock/adblock-lock.json (committed):
 *
 * - `npm run adblock:fetch` downloads exactly the pinned files, but only those missing or not matching their hash. A
 *   download that doesn't match is refused, so a build can never ship anything but the pinned files. It then builds
 *   the engine from them: resources/adblock/engine.bin, with the script library (resources.json) beside it.
 *   `build.ps1` runs it, and copies both into the app.
 * - `npm run adblock:update` moves the pin to the repository's newest commit (or `npm run adblock:update -- <sha>`),
 *   rewriting the lock, then fetches and builds as above. `update.ps1` runs it. Commit the lock afterwards.
 *
 * The pin says the files are the ones looked at when it was moved, unchanged since: not that they were safe then.
 * Only GitHub is contacted, and nothing is sent to it but the file names and the commit.
 */

import { createHash } from 'node:crypto';
import console from 'node:console';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { ElectronBlocker, fullLists } from '@ghostery/adblocker-electron';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const adblockDir = join(root, 'resources', 'adblock');
const listsDir = join(adblockDir, 'lists');
const lockPath = join(adblockDir, 'adblock-lock.json');
const enginePath = join(adblockDir, 'engine.bin');
const shippedResourcesPath = join(adblockDir, 'resources.json');

const REPOSITORY = 'ghostery/adblocker';
/** Where in the repository the package keeps the files it fetches (its `master` URLs, less this prefix). */
const ASSETS = 'packages/adblocker/assets';
const MASTER_PREFIX = `https://raw.githubusercontent.com/${REPOSITORY}/master/${ASSETS}/`;
/** The script library: run in pages, so the one file that must never come from anywhere but the pin. */
const RESOURCES_FILE = 'ublock-origin/resources.json';
/** No list or library is anywhere near this; a bigger download is refused rather than read. */
const MAX_FILE_BYTES = 20 * 1024 * 1024;

/**
 * The files to pin: the package's own full set of lists, in its order, and the script library.
 * @returns {string[]} Paths under the assets folder.
 */
function pinnedPaths() {
  const lists = fullLists.map((url) => {
    if (!url.startsWith(MASTER_PREFIX)) {
      throw new Error(`The ad-block package fetches a list from somewhere this script doesn't pin: ${url}`);
    }
    return url.slice(MASTER_PREFIX.length);
  });
  return [...lists, RESOURCES_FILE];
}

/**
 * A file's SHA-256, in hex.
 * @param {Buffer} bytes The file's bytes.
 * @returns {string} The digest.
 */
function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Downloads one file at a commit, refusing anything over `MAX_FILE_BYTES`.
 * @param {string} commit The commit's full SHA.
 * @param {string} path The file's path under the assets folder.
 * @returns {Promise<Buffer>} Its bytes.
 */
async function download(commit, path) {
  const url = `https://raw.githubusercontent.com/${REPOSITORY}/${commit}/${ASSETS}/${path}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok || !response.body) {
    throw new Error(`Downloading ${path} at ${commit.slice(0, 12)} failed: HTTP ${response.status}.`);
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    total += chunk.length;
    if (total > MAX_FILE_BYTES) {
      throw new Error(`${path} is over ${MAX_FILE_BYTES / 1024 / 1024} MB; refused.`);
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * The repository's newest commit on its default branch.
 * @returns {Promise<string>} Its full SHA.
 */
async function newestCommit() {
  const response = await fetch(`https://api.github.com/repos/${REPOSITORY}/commits/master`, {
    headers: { accept: 'application/vnd.github.sha' },
    signal: AbortSignal.timeout(30_000),
  });
  const sha = (await response.text()).trim();
  if (!response.ok || !/^[0-9a-f]{40}$/.test(sha)) {
    throw new Error(`Could not read ${REPOSITORY}'s newest commit: HTTP ${response.status}.`);
  }
  return sha;
}

/**
 * Where a pinned file is kept on disk.
 * @param {string} path Its path under the assets folder.
 * @returns {string} The local path.
 */
function localPath(path) {
  return join(listsDir, ...path.split('/'));
}

/**
 * Makes sure every pinned file is on disk and matches its hash, downloading only those that aren't.
 * @param {{ commit: string, files: { path: string, sha256: string }[] }} lock The pin.
 */
async function fetchPinned(lock) {
  for (const { path, sha256: expected } of lock.files) {
    const local = localPath(path);
    if (existsSync(local) && sha256(readFileSync(local)) === expected) {
      continue;
    }
    const bytes = await download(lock.commit, path);
    const actual = sha256(bytes);
    if (actual !== expected) {
      throw new Error(`${path} at ${lock.commit.slice(0, 12)} doesn't match the lock (got ${actual}); refused.`);
    }
    mkdirSync(dirname(local), { recursive: true });
    writeFileSync(local, bytes);
    console.log(`Fetched ${path}.`);
  }
}

/**
 * Builds the engine the app ships from the pinned files, as the package itself would from its lists (same lists, same
 * order, default settings), and copies the script library beside it for the app's own list refreshes.
 * @param {{ files: { path: string }[] }} lock The pin.
 */
function buildEngine(lock) {
  const lists = lock.files.filter((file) => file.path !== RESOURCES_FILE).map((file) => readFileSync(localPath(file.path), 'utf-8'));
  const resources = readFileSync(localPath(RESOURCES_FILE), 'utf-8');
  const engine = ElectronBlocker.parse(lists.join('\n'));
  engine.updateResources(resources, sha256(Buffer.from(resources)));
  writeFileSync(enginePath, Buffer.from(engine.serialize()));
  writeFileSync(shippedResourcesPath, resources);
  console.log(`Built the ad-block engine from ${lists.length} lists at ${lock.commit.slice(0, 12)}.`);
}

/**
 * Moves the pin to a commit: downloads every file there and records its hash.
 * @param {string} commit The commit's full SHA.
 * @returns {Promise<object>} The new lock.
 */
async function pin(commit) {
  const files = [];
  for (const path of pinnedPaths()) {
    const bytes = await download(commit, path);
    mkdirSync(dirname(localPath(path)), { recursive: true });
    writeFileSync(localPath(path), bytes);
    files.push({ path, sha256: sha256(bytes), bytes: bytes.length });
  }
  const lock = { repository: REPOSITORY, commit, pinned: new Date().toISOString().slice(0, 10), files };
  writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
  return lock;
}

const [mode, argument] = process.argv.slice(2);
try {
  mkdirSync(listsDir, { recursive: true });
  if (mode === '--update') {
    const previous = existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, 'utf-8')) : null;
    const commit = argument ?? (await newestCommit());
    if (!/^[0-9a-f]{40}$/.test(commit)) {
      throw new Error(`Not a full commit SHA: ${commit}`);
    }
    const lock = previous?.commit === commit ? previous : await pin(commit);
    console.log(
      previous?.commit === commit
        ? `The lists are already pinned to ${commit.slice(0, 12)}.`
        : `Pinned the lists to ${commit.slice(0, 12)}${previous ? ` (was ${previous.commit.slice(0, 12)})` : ''}. Commit resources/adblock/adblock-lock.json.`,
    );
    await fetchPinned(lock);
    buildEngine(lock);
  } else if (mode === '--fetch') {
    if (!existsSync(lockPath)) {
      throw new Error('No resources/adblock/adblock-lock.json: run npm run adblock:update first.');
    }
    const lock = JSON.parse(readFileSync(lockPath, 'utf-8'));
    const wanted = pinnedPaths();
    const pinned = lock.files.map((file) => file.path);
    if (wanted.join('\n') !== pinned.join('\n')) {
      throw new Error('The ad-block package now uses other lists than the lock pins: run npm run adblock:update.');
    }
    await fetchPinned(lock);
    buildEngine(lock);
  } else {
    console.error('Usage: node scripts/update-adblock-lists.mjs --fetch | --update [<commit sha>]');
    process.exit(2);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  // Not `process.exit`: a download still closing would trip an assertion in Node on Windows.
  process.exitCode = 1;
}
