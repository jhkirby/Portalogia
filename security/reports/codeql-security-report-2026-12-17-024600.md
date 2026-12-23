# Portalogia CodeQL Security Report

- **Date:** 2026-12-17 02:46 (local)
- **Branch / commit:** `polish` @ `ee286e7`. Nothing under `src/` or `scripts/` had uncommitted changes when the scan started.
- **Tooling:** CodeQL CLI 2.27.7 · `codeql/javascript-queries` 2.5.2 · custom queries on `codeql/javascript-all` 2.10.3
- **Scope:** `src/`, `scripts/` and `electron.vite.config.ts`: all 472 files CodeQL found were scanned. Tests, `node_modules/` and build output are excluded.
- **Suites run:**
  - `portalogia/security-queries`: 14 custom queries in `security/codeql/queries/`.
  - `javascript-security-extended`: GitHub's standard suite.
- **Reproduce:** `powershell -NoProfile -ExecutionPolicy Bypass -File security/codeql/run-analysis.ps1`. Raw results go to `security/codeql/results/`, which is git-ignored.
- **Companion report:** `manual-security-report-2026-12-17-020421.md`. IDs like SEC-018 below refer to it.
- **Fixes:** CQ-003, CQ-004 and CQ-005 fixed on 2026-12-17; see "Fix log".

## Summary

CodeQL found no Critical, High or Medium issue. The custom suite returned 191 results, of which 161 are an inventory of IPC handlers rather than problems; the other 30, plus 8 from the standard suite, were each checked against the source. After triage, 5 Low and 5 Informational findings remain. The rest are false positives, listed with reasons below.

The inter-process boundary still holds up well. Of 161 IPC handlers, 10 were flagged as lacking a recognised sender check. Six of those are the search page's handlers, which do check their sender through a helper the query doesn't know by name. The other four are harmless or deliberate. The navigation, schema-validation and note-path fixes made after October's report are in place.

**A clean result here doesn't mean the app is clean.** CodeQL found none of the four High issues in the manual report. The page exporter's path (SEC-001) comes from `executeJavaScript`, which the queries don't treat as untrusted input. The network-share request from a note (SEC-002), local-page file access (SEC-003) and planted programs (SEC-004) depend on how Chromium and Windows behave, which these queries don't model.

Count after triage: **0 Critical, 0 High, 0 Medium, 5 Low, 5 Informational.**

## Findings

| ID | Severity | Location | Rule | Summary |
|----|----------|----------|------|---------|
| CQ-001 | Low | `src/main/browser/MarkdownVault.ts:109` (also `src/main/platform/readFileCapped.ts:34`) | `portalogia/ipc-to-filesystem-path` (CWE-22) | A note's link or image target decides which file main reads. It is now confined to the note's allowed folders, unlike in October, but those include the parent of the note's folder when there is no vault. Same issue as SEC-018. |
| CQ-002 | Low | `src/shared/csp.ts:28` | `portalogia/weak-content-security-policy` (CWE-693) | App pages may load images from any `https:` host. Same as SEC-026, open since October. |
| CQ-003 | Low | `src/main/windows/ThemeCrossfade.ts:155` | `js/insecure-temporary-file` (CWE-377) | Screenshots of open pages are written to the shared temp folder without owner-only permissions. The name is random, and on Windows the temp folder is per user. Same as SEC-023. |
| CQ-004 | Low | `src/main/index.ts:695` | `portalogia/ipc-handler-missing-sender-check` (CWE-863) | `TabPageCopied` accepts any sender. A page can only trigger a false "copied" notice. |
| CQ-005 | Low | `src/renderer/lib/markdown/formatted/toMarkdown.ts:252` (also `:276`) | `js/incomplete-sanitization` (CWE-116) | Backslashes aren't escaped when table text or link titles are written back as Markdown. Text such as `\|` in a table cell, or a title containing `\"`, can change the note's structure when saved. Mainly a data-correctness bug; not reproduced. |
| CQ-006 | Info | `src/main/adblock/AdBlocker.ts:250`, `:253` | `portalogia/ipc-handler-missing-sender-check`, `portalogia/ipc-payload-not-validated` | The ad-block library's own handlers accept any page. By design: its script runs in every page, and it answers only the sender. |
| CQ-007 | Info | `src/main/browser/editableFocus.ts:29` | `portalogia/ipc-handler-missing-sender-check` | Any page may report whether its own caret is in a text box. Keyed by sender, so a page affects only itself. By design. |
| CQ-008 | Info | `src/main/terminal/TerminalManager.ts:56` | `portalogia/ipc-to-command-execution` (CWE-78) | Terminal input reaches a shell, as a terminal must. The handler checks that the sender owns that terminal. |
| CQ-009 | Info | `src/shared/csp.ts:23`, `:55`, `src/shared/markdown/csp.ts:23` | `portalogia/weak-content-security-policy` | `'unsafe-inline'` scripts are allowed in development builds only. |
| CQ-010 | Info | `scripts/update-geo-databases.mjs:62`, `:102` | `js/file-access-to-http`, `js/file-system-race` (CWE-367) | A build script builds a download address from its lock file and checks a file before replacing it. The edition is format-checked, the host is fixed, and downloads must match a pinned hash. |

## Fix log

Fixes made on 2026-12-17, after this report was written, on branch `polish` (not yet committed). Line numbers in the Findings table above refer to the code as it was before these fixes.

| ID | Status | What changed | Where |
|----|--------|--------------|-------|
| CQ-001 | Fixed (2026-12-23, owner's decision) | Same as SEC-018: a note outside a vault now reaches only its own folder and the folders inside it, both when a name is looked up and when a path is read, so the parent of its folder is no longer allowed. See the manual report's fix log. **Left as is:** the check is on path text, so a symlink or junction inside an allowed folder is still followed. | `src/main/browser/MarkdownVault.ts` (`searchRoots`) |
| CQ-002 | Fixed (2026-12-23, owner's decision) | Same as SEC-026: no app page shows web pictures, so `https:` was dropped from their `img-src`, now `'self' data: blob:`. See the manual report's fix log. | `src/shared/csp.ts` (`buildAppPageCsp`) |
| CQ-003 | Fixed | Same as SEC-023: snapshots now go to the app's own owner-only `theme-fade` folder, emptied of crash leftovers on first use. | `src/main/windows/ThemeCrossfade.ts:20` |
| CQ-004 | Fixed | `TabPageCopied` is accepted only from the app's own windows and tabs. | `src/main/index.ts:715` |
| CQ-005 | Fixed | A link or image title now escapes backslashes as well as quotes. Table cells were already safe: a cell whose minimal form reads back differently is rewritten in fully escaped form, which escapes backslashes. A new unit test covers both. | `src/renderer/lib/markdown/formatted/toMarkdown.ts:275`; test in `tests/unit/markdownRoundTrip.spec.ts` |
| CQ-006 – CQ-010 | No change needed | Informational, by design, as described above. | — |

**Verification:** unit tests (`npm run test:unit`, 504 passed, 10 of them new in `tests/unit/securityFixesDecember.spec.ts`), type checks, and a full e2e run (`npm run test:e2e`, 148 passed, 0 failed, 0 skipped).

## False positives

| Location | Rule | Why it isn't an issue |
|----------|------|----------------------|
| `src/main/ipc/registerSearchIpc.ts:60`, `:63`, `:64`, `:65`, `:66`, `:72` | `portalogia/ipc-handler-missing-sender-check` | All six go through `handlePage`, which refuses any sender that `searchPageSenderOf` doesn't accept. The query doesn't recognise that guard's name. |
| `src/main/ipc/registerSearchIpc.ts:61` | `portalogia/ipc-to-outbound-request` | The page supplies a search query and category, not an address. |
| `src/main/browser/TabManager.ts:1028`, `src/main/ipc/registerTabIpc.ts:128` | `portalogia/ipc-to-unvalidated-navigation` | The address is checked with `isNavigableUrl` at `TabManager.ts:983`, just before loading. This is October's CS-001, now fixed. |
| `src/main/browser/BookmarkStore.ts:379`, `src/main/search/SearchQuotaStore.ts:74` | `portalogia/ipc-to-filesystem-path` | The path is fixed when the store is created. Only the file's contents depend on the request. |
| `src/main/browser/ElementEditStore.ts:111` | `portalogia/unvalidated-json-parse` | Each entry is checked against a schema a few lines later. |
| `src/main/platform/AudioMonitor.ts:184`, `src/main/platform/WeatherMonitor.ts:58` | `portalogia/unvalidated-json-parse` | Fields are type-checked by hand before use. |
| `src/main/search/fixtureFetch.ts:24` | `portalogia/unvalidated-json-parse` | Test fixtures only; packaged builds ignore them. |
| `src/shared/csp.ts:45` | `portalogia/weak-content-security-policy` | This line removed the `https:` image source for the trace page. Since CQ-002's fix, no app page has one, and the line only drops `blob:`. |
| `src/shared/csp.ts:61` | `portalogia/weak-content-security-policy` | The search results page has to show images from the web. |
| `src/main/browser/MarkdownCodeRunner.ts:247` | `js/insecure-temporary-file` | Written inside a new, randomly named, owner-only folder. This is October's CS-009, now fixed. |
| `src/shared/markdown/plainText.ts:22` (two results) | `js/incomplete-multi-character-sanitization` | The output is plain text for export, never shown as HTML. Unchanged since October. |

## Status of October's CodeQL findings

| Earlier ID | Status in this scan |
|---|---|
| CS-001 | Fixed; still flagged, as a false positive. |
| CS-002 | Fixed for absolute paths; the remainder was CQ-001, fixed (2026-12-23). |
| CS-003, CS-005, CS-007, CS-008 | No longer reported. |
| CS-004 | No longer reported. A smaller gap remains (SEC-019). |
| CS-006 | Fixed (2026-12-23): CQ-002. |
| CS-009 | Fixed; still flagged, as a false positive. |
| CS-010, CS-011, CS-012 | By design: CQ-006, CQ-007, CQ-009. |

## Limitations

- CodeQL doesn't follow data across the preload bridge or through React state, and recognises sender checks by name.
- Values returned by `executeJavaScript` aren't treated as untrusted, which is why SEC-001 was missed. A custom query could cover it.
- Adding `searchPageSenderOf` to the known guards in `security/codeql/lib/PortalogiaIpc.qll` would remove six false positives.
- Dependencies, packaging and Electron fuses are outside its reach; see the manual report.
