// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-11-23

/**
 * Site tracing's offline location databases (DB-IP Lite: IP to Country and IP to ASN, CC BY 4.0), which `GeoLookup`
 * reads from resources/geo. The `.mmdb` files aren't kept in git: a new edition comes out every month, and git would
 * keep every one. Instead resources/geo/geo-lock.json (committed) pins the edition and each file's SHA-256, and:
 *
 * - `npm run geo:fetch` downloads exactly that edition, but only when a file is missing or doesn't match its hash.
 *   A download that doesn't match is refused, so a build can never ship a database other than the pinned one.
 *   `build.ps1` runs it.
 * - `npm run geo:update` (or `npm run geo:update -- 2026-12`) moves to a new edition: downloads it, and rewrites the
 *   lock and resources/geo/SOURCE.md to match. Commit both afterwards.
 *
 * Only DB-IP's own download server is contacted, and nothing is sent to it but the file names.
 */

import { createHash } from 'node:crypto';
import console from 'node:console';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const geoDir = join(root, 'resources', 'geo');
const lockPath = join(geoDir, 'geo-lock.json');
const databases = [
  { name: 'country', file: 'dbip-country-lite.mmdb', title: 'IP to Country Lite' },
  { name: 'asn', file: 'dbip-asn-lite.mmdb', title: 'IP to ASN Lite' },
];

/**
 * This month's edition, as DB-IP names it (`2026-11`).
 * @returns {string} The year and month.
 */
function currentEdition() {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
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
 * Downloads and unpacks one database.
 * @param {string} name `country` or `asn`.
 * @param {string} edition e.g. `2026-11`.
 * @returns {Promise<Buffer>} The `.mmdb` file's bytes.
 */
async function download(name, edition) {
  const url = `https://download.db-ip.com/free/dbip-${name}-lite-${edition}.mmdb.gz`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url} answered ${response.status}`);
  }
  return gunzipSync(Buffer.from(await response.arrayBuffer()));
}

/**
 * The pinned edition and hashes.
 * @returns {{ edition: string, sha256: Record<string, string> }} The lock.
 */
function readLock() {
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  if (typeof lock.edition !== 'string' || !/^\d{4}-\d{2}$/.test(lock.edition) || typeof lock.sha256 !== 'object') {
    throw new Error(`${lockPath} is malformed.`);
  }
  return lock;
}

/** Makes resources/geo hold exactly the pinned edition, downloading only what's missing or different. */
async function fetchPinned() {
  const lock = readLock();
  for (const database of databases) {
    const path = join(geoDir, database.file);
    const expected = lock.sha256[database.file];
    if (typeof expected !== 'string') {
      throw new Error(`${lockPath} has no hash for ${database.file}.`);
    }
    if (existsSync(path) && sha256(readFileSync(path)) === expected) {
      console.log(`${database.file} is already edition ${lock.edition}.`);
      continue;
    }
    const bytes = await download(database.name, lock.edition);
    const actual = sha256(bytes);
    if (actual !== expected) {
      throw new Error(
        `Downloaded ${database.file} (edition ${lock.edition}) doesn't match its pinned hash: expected ${expected}, ` +
          `got ${actual}. Not written.`,
      );
    }
    writeFileSync(path, bytes);
    console.log(`Wrote ${database.file} (${(bytes.length / 1e6).toFixed(1)} MB), edition ${lock.edition}, hash verified.`);
  }
}

/**
 * Moves to a new edition: downloads it, then rewrites the lock and SOURCE.md.
 * @param {string} edition e.g. `2026-12`.
 */
async function updateTo(edition) {
  if (!/^\d{4}-\d{2}$/.test(edition)) {
    throw new Error(`An edition is a year and month, like 2026-12; got "${edition}".`);
  }
  const hashes = {};
  for (const database of databases) {
    const bytes = await download(database.name, edition);
    writeFileSync(join(geoDir, database.file), bytes);
    hashes[database.file] = sha256(bytes);
    console.log(`Wrote ${database.file} (${(bytes.length / 1e6).toFixed(1)} MB)`);
  }
  writeFileSync(lockPath, `${JSON.stringify({ edition, sha256: hashes }, null, 2)}\n`, 'utf8');
  writeFileSync(
    join(geoDir, 'SOURCE.md'),
    `# Location databases

Site tracing estimates each hop's country and network from these files, offline (\`src/main/net/GeoLookup.ts\`).

| File | Database | Edition |
| --- | --- | --- |
${databases.map((database) => `| \`${database.file}\` | DB-IP ${database.title} | ${edition} |`).join('\n')}

- Source: https://db-ip.com/db/lite.php (downloaded from \`https://download.db-ip.com/free/dbip-<name>-lite-${edition}.mmdb.gz\`)
- License: Creative Commons Attribution 4.0 International (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/
- Required attribution: **IP Geolocation by DB-IP** (https://db-ip.com). Given in the trace view (the tooltip on the
  *Network* and *Estimated Country* headings), in \`license/THIRD_PARTY_NOTICES.txt\` and \`docs/privacy.md\` (both ship
  beside \`Portalogia.exe\`), in \`README.md\` and \`docs/user_guide.md\`, and in the trace's PDF and JSON exports.

The \`.mmdb\` files aren't in git. \`geo-lock.json\` pins the edition and each file's SHA-256; \`npm run geo:fetch\`
downloads exactly that edition (\`build.ps1\` runs it), and \`npm run geo:update\` (or \`npm run geo:update -- 2026-12\`)
moves to a new one, rewriting the lock and this file.
`,
    'utf8',
  );
  console.log(`Pinned edition ${edition} in resources/geo/geo-lock.json and SOURCE.md. Commit both.`);
}

const [mode, editionArg] = process.argv.slice(2);
if (mode === '--fetch') {
  await fetchPinned();
} else {
  await updateTo(mode ?? editionArg ?? currentEdition());
}
