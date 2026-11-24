# Location databases

Site tracing estimates each hop's country and network from these files, offline (`src/main/net/GeoLookup.ts`).

| File | Database | Edition |
| --- | --- | --- |
| `dbip-country-lite.mmdb` | DB-IP IP to Country Lite | 2026-11 |
| `dbip-asn-lite.mmdb` | DB-IP IP to ASN Lite | 2026-11 |

- Source: https://db-ip.com/db/lite.php (downloaded from `https://download.db-ip.com/free/dbip-<name>-lite-2026-11.mmdb.gz`)
- License: Creative Commons Attribution 4.0 International (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/
- Required attribution: **IP Geolocation by DB-IP** (https://db-ip.com). Given in the trace view (the tooltip on the
  *Network* and *Estimated Country* headings), in `license/THIRD_PARTY_NOTICES.txt` and `docs/privacy.md` (both ship
  beside `Portalogia.exe`), in `README.md` and `docs/user_guide.md`, and in the trace's PDF and JSON exports.

The `.mmdb` files aren't in git. `geo-lock.json` pins the edition and each file's SHA-256; `npm run geo:fetch`
downloads exactly that edition (`build.ps1` runs it), and `npm run geo:update` (or `npm run geo:update -- 2026-12`)
moves to a new one, rewriting the lock and this file.
