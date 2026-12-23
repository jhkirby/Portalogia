# Portalogia Manual Security Report

- **Date:** 2026-12-17
- **Branch / commit:** `polish` @ `ee286e7`
- **Method:** manual source review, plus small proof-of-concept scripts run against the repo's own code and its Electron binary with temporary profiles. No source file was changed.
- **Companion report:** the CodeQL scan is reported separately in this folder.
- **Fixes:** 11 findings fixed and 1 partly fixed on 2026-12-17, and on 2026-12-18 SEC-002, SEC-003, SEC-005, SEC-006, SEC-008, SEC-011, SEC-012 and the rest of SEC-013 were fixed by the owner's decision; see "Fix log". The rest are listed under "Awaiting a decision".

## Summary

Portalogia's basic Electron hardening is sound. Every window and view is sandboxed and isolated, app pages refuse navigation and popups, IPC handlers check their sender, and nearly every payload is validated. I found no way for an ordinary web page to run code on the computer just by being visited. The serious problems are where content the user *saves or opens* (a web page being exported, a downloaded note, a saved `.html` file) is trusted more than it should be.

Four findings matter most. A hostile page can make "export web files" write a file of its choosing outside the folder the user picked (SEC-001). Opening a Markdown note can make the app request a file from a network share named in the note, with no click, which on Windows can expose the user's sign-in hash (SEC-002). Opening a local `.html` file lets its scripts read other files on the computer and send them out (SEC-003). Running a harmless-looking code block can start a program planted beside the note, because Windows looks in the note's folder first (SEC-004). Below these, saved passwords are filled into hidden boxes without any user action (SEC-005), and login cookies are stored unencrypted (SEC-006).

Two patterns recur. The first is trust in values from the page's side: the exporter uses a page-controlled value and the page title in file paths. The second is Electron's defaults left in place: several findings trace back to fuses and a permission handler that were never set. The app also has no update mechanism, so Chromium fixes reach users only through a manual rebuild (SEC-008).

Count by severity: **0 Critical, 4 High, 5 Medium, 18 Low.** The Evidence column of the second table says which findings were demonstrated and which rest on reading alone.

## Findings

| ID | Severity | Location | Category | Summary |
|----|----------|----------|----------|---------|
| SEC-001 | High | `src/main/browser/PageDocumentExporter.ts:67` (value from `:46`) | OWASP A01:2021 (CWE-22) | The exporter puts `resource.kind`, returned by a script running in the page's own world, straight into the output path. A page can set it to `../../…` and have its own file written outside the chosen folder. |
| SEC-002 | High | `src/renderer/lib/markdown/renderNote.ts:107` (also `src/shared/markdown/csp.ts:29`) | OWASP A01:2021 (CWE-200, CWE-73) | A note's HTML can name a network share in a `style` background or an SVG image. Opening the note requests `file://host/share/…` automatically; the page's CSP doesn't stop it. |
| SEC-003 | High | `src/main/browser/TabManager.ts:1353` | OWASP A05:2021 (CWE-552, CWE-200) | "Open web page" loads a local `.html` as `file://` with scripts on. Its scripts can read any other file whose path they know and send it to a server. |
| SEC-004 | High | `src/main/browser/MarkdownCodeRunner.ts:163` (folder passed at `TabManager.ts:1993`) | OWASP A08:2021 (CWE-426, CWE-427) | Code blocks start `python`, `go`, `cmd.exe`, `powershell.exe` and others by bare name with the note's folder as working directory. A same-named program beside the note runs instead. |
| SEC-005 | Medium | `src/preload/tabSecrets.ts:223` (sent from `src/main/browser/SecretsController.ts:132`) | OWASP A04:2021 (CWE-522) | Saved passwords are filled on page load with no user action and no visibility check, including into boxes added later. Any script on that origin can read them. `http:` origins are allowed too (`src/shared/secrets.ts:27`, `:41`). |
| SEC-006 | Medium | `scripts/windows/build.ps1:128` | OWASP A02:2021, A05:2021 (CWE-311, CWE-312) | The build ships Electron with default fuses and unsigned. Cookies are stored in plaintext, and `RunAsNode`, `NODE_OPTIONS`, `--inspect` and extra `file://` privileges are on. |
| SEC-007 | Medium | `src/main/browser/MarkdownVault.ts:332` | OWASP A04:2021 (CWE-1333) | The backlink regex takes quadratic time and runs in the main process on notes up to 2 MB. One crafted note in a vault freezes the whole browser. |
| SEC-008 | Medium | `package.json:74` (installed 44.5.1) | OWASP A06:2021 (CWE-1104) | Electron is behind: 44.13.2 is the newest 44.x and 45.8.1 the newest release. `npm audit` lists GHSA-jr5w-w6x2-84p9 for this version. With no update mechanism, users stay on the Chromium they installed. |
| SEC-009 | Medium | `src/main/browser/TabManager.ts:9698` (used at `:4893`) | OWASP A01:2021 (CWE-22) | `sanitizeFileName` keeps `..`. Exporting a page titled `..` writes `index.html`, `css/` and `js/` into the parent of the chosen folder, replacing an `index.html` already there. |
| SEC-010 | Low | `src/main/index.ts:353` | OWASP A05:2021 (CWE-276) | There is a permission *request* handler but no permission *check* handler. Sites are told camera, microphone, location and others are "granted", and can read device names. Real microphone and clipboard-read calls were still refused. |
| SEC-011 | Low | `src/preload/tabComments.ts:523` (also `src/preload/tabTextBoxes.ts:388`) | OWASP A01:2021 (CWE-200) | Keys typed into a private comment or text box still reach the page's window-level capture listeners, so a site can record the note as it is typed. |
| SEC-012 | Low | `src/main/adblock/AdBlocker.ts:226` | OWASP A08:2021 (CWE-494) | The ad-block engine, including scriptlets that run in every page, is downloaded at run time without a pinned hash or signature. |
| SEC-013 | Low | `src/main/browser/SecretsController.ts:219` | OWASP A04:2021 (CWE-200) | Copied secrets aren't excluded from Windows clipboard history or cloud clipboard, and aren't cleared if the app quits before its timer runs. |
| SEC-014 | Low | `src/main/browser/SecretsController.ts:113` (shown at `src/renderer/components/SecretsViewer/SecretsViewer.tsx:352`) | OWASP A07:2021 (CWE-549, CWE-522) | Opening the Secrets page sends every secret to it in plaintext and shows each on hover, with no Windows sign-in check. |
| SEC-015 | Low | `src/renderer/components/AddressBar/AddressBar.tsx:519` (also `src/renderer/lib/pageLabel.ts:18`) | OWASP A04:2021 (CWE-451) | When idle, the address bar shows a bookmark name or bare domain, with no sign that a page is plain `http:`. |
| SEC-016 | Low | `src/main/browser/CommentController.ts:24` (load at `src/main/browser/TextBoxStore.ts:109`) | OWASP A04:2021 (CWE-20) | Annotation messages accept values the saved file's schema rejects (a colour of 999, for example). Loading is all-or-nothing, so one bad entry empties the list and the next save overwrites the file. Needs a compromised tab renderer. |
| SEC-017 | Low | `src/main/windows/MainWindow.ts:91` (also `:66`, `src/main/browser/TabManager.ts:1111`) | OWASP A05:2021 (CWE-489) | `ELECTRON_RENDERER_URL` is honoured in packaged builds, so whoever can set the app's environment can replace its own pages. Only `src/main/index.ts:364` checks `app.isPackaged`. |
| SEC-018 | Low | `src/main/browser/MarkdownVault.ts:126` | OWASP A01:2021 (CWE-22, CWE-59) | For a note outside a vault, the *parent* of its folder is also readable. A note in Downloads can therefore pull in notes and images from the whole home folder. The check is on path text only, so links on disk are followed. |
| SEC-019 | Low | `src/main/browser/MarkdownVault.ts:513` | OWASP A10:2021 (CWE-918, CWE-367) | The public-address check and the image fetch resolve the host separately, so a host that changes its DNS answer between them can reach a private address. Needs a click. |
| SEC-020 | Low | `src/main/browser/PageDocumentExporter.ts:91` | OWASP A04:2021 (CWE-400) | Exported resources are read fully into memory before the size limit is applied. |
| SEC-021 | Low | `src/main/search/imageDownload.ts:51` | OWASP A04:2021 (CWE-434) | A downloaded image's suggested name keeps the server's extension, even `.exe`, and neither this nor the page exporter marks files as coming from the internet. |
| SEC-022 | Low | `src/shared/markdown/parser.ts:244` (also `src/shared/markdown/structure.ts:120`) | OWASP A04:2021 (CWE-1333, CWE-674) | Small crafted notes hang the note's tab, and deep quote nesting overflows the stack. The effect is limited to that tab. |
| SEC-023 | Low | `src/main/windows/ThemeCrossfade.ts:145` | OWASP A04:2021 (CWE-377, CWE-459) | Changing theme writes screenshots of open pages to the temp folder; a crash leaves them behind. |
| SEC-024 | Low | `src/main/platform/WeatherMonitor.ts:13` | OWASP A04:2021 (CWE-359) | The app contacts two IP-location services, then a weather service, without asking. I saw no opt-in. |
| SEC-025 | Low | `package-lock.json:7413` (`vite`), `:4144` (`cross-spawn`) | OWASP A06:2021 (CWE-1104) | `npm audit` reports 27 vulnerable packages (2 critical, 5 high, 20 moderate), mostly build tools. See "Dependencies". |
| SEC-026 | Low | `src/shared/csp.ts:28` | OWASP A05:2021 (CWE-693) | App pages still allow images from any `https:` host (CS-006 from October, unchanged). |
| SEC-027 | Low | `_drive_tmp.mjs:8` (also `_drive_tmp2.mjs`–`_drive_tmp6.mjs`, `_drive_find.mjs`) | OWASP A05:2021 (CWE-540) | Seven scratch scripts are still tracked. They contain local user paths, and the `_drive_tmp*` ones start the app on the real development profile. |

## Fix log

Fixes made on 2026-12-17, after this report was written, on branch `polish` (not yet committed). Line numbers in the Findings table above refer to the code as it was before these fixes. The findings not listed here wait for a decision: see "Awaiting a decision".

| ID | Status | What changed | Where |
|----|--------|--------------|-------|
| SEC-001 | Fixed | Every entry the in-page script returns is now checked: only `css` or `js` may name a folder, and only an `http(s)` address is fetched. A page's changed `Array.prototype.push` can no longer choose the path. | `src/main/browser/PageDocumentExporter.ts:35` (`toResources`) |
| SEC-002 | Fixed (2026-12-18, owner's decision) | No page ever requests a file on another computer. Every request of every page in the app's session is checked before it's sent, and any `file:` address naming a host (`file://host/…`) or whose path starts with two separators however written (`file:////host/…`, `%5C%5C`, `//?/UNC/…`) is stopped. This covers a note's CSS backgrounds, SVG images, pictures and links alike, so no single way of naming a share has to be found and sanitized. A file on this computer (`file:///C:/…`, `file://localhost/…`) still loads. **Trade-off:** a note kept on a network share no longer shows pictures from a share. | `src/main/net/networkShare.ts` (`isNetworkShareUrl`), `src/main/index.ts` (request guard) |
| SEC-003 | Fixed (2026-12-18, owner's decision) | A page opened with Open File is no longer loaded as `file:`. It's served as `portalogia-local://<random id>/<name>`, and that address reaches only the page's own folder and the folders inside it: no path out of it, no link or junction leading out, no folder listings. Each opened page gets its own id, so its own origin, and CORS is off, so no other page can read its files. Such an address can't be typed, linked or restored; after a restart a tab at one shows an "open it again" page. The page also has no internet by default: every request from it to the web is stopped (fetch, images, frames, beacons), it can't navigate or open a window to the web, and WebRTC is limited to proxied connections. A network button in the toolbar (where the ad blocker would be) turns the internet on for that tab, from its next request. **Left as is:** DNS prefetch hints aren't stopped, so a page could leak a little through the names it asks to be looked up. | `src/main/protocol/localPages.ts`, `src/main/index.ts` (scheme, handler, request guard), `src/main/adblock/AdBlocker.ts` (`addRequestGuard`), `src/main/browser/TabManager.ts` (`openLocalPage`, `setLocalNetwork`, `localPageMayOpen`) |
| SEC-004 | Fixed | Interpreters are found by full path, searching only absolute `PATH` folders and never the note's folder (`findProgram`). `powershell.exe` and `cmd.exe` come from `System32`. The note's folder is still the working directory, so scripts that read files beside the note work as before. | `src/main/platform/findProgram.ts`, `src/main/browser/MarkdownCodeRunner.ts:165` |
| SEC-007 | Fixed | The backlink scan takes each `](…)` target in one pass, without backtracking, and checks its extension afterwards. A 1.2 MB crafted line now takes about 2 ms instead of growing with the square of the note's length. | `src/main/browser/MarkdownVault.ts:335` |
| SEC-009 | Fixed | `sanitizeFileName` also strips control characters and trailing dots and spaces, and a name of only dots becomes `page`. A page titled `..` now exports into a folder named `page`. | `src/main/browser/TabManager.ts:9713` |
| SEC-010 | Fixed | A permission check handler now gives the same answer as the request handler: only fullscreen and sanitized clipboard writes, only for web pages. Sites are no longer told that camera, microphone or location are granted. | `src/main/index.ts:376` |
| SEC-013 | Fixed (2026-12-18, owner's decision) | A secret still on the clipboard is cleared when the app quits (the quit waits up to 0.5 s for the check). On Windows a copied secret is now put on the clipboard with `CanIncludeInClipboardHistory` and `CanUploadToCloudClipboard` (both 0) and `ExcludeClipboardContentFromMonitorProcessing`, so clipboard history (Win+V) and the cloud clipboard leave it out. It's written by Windows PowerShell from System32, with the secret on standard input (never the command line). If the helper fails, the secret is copied the ordinary way and a warning is logged. | `src/main/platform/privateClipboard.ts`, `src/main/browser/SecretsController.ts` (`copyForAWhile`), `src/main/index.ts:165` |
| SEC-005 | Fixed (2026-12-18, owner's decision) | Saved secrets are never filled on page load. A page is sent the secrets saved for it, and a box fills only once the user clicks or tabs into it (a real click or Tab: a page's script can't fake either); the other boxes of that form with secrets fill with it. A box fills only if it is on show (not hidden, transparent, invisible, under 4 px or pushed off the page, judged with each ancestor), empty, open for typing, and in a form that sends to the page's own site (its `action` and every `formaction`). Only `https:` pages are filled, plus plain `http:` on this computer (`localhost`, `127.0.0.1`, `[::1]`); only the tab's own page, never a frame; and only the very page a secret was saved for (same origin and path, ignoring a trailing `/`). A secret learns the kind of box it was first filled into, and one first filled into a password box only ever fills password boxes after that. Each web tab has an autofill button in the toolbar, left of the ad blocker: on by default, and off means the tab's pages are never sent a secret. Each secret also has its own fill switch on the Secrets page. The save-login prompt that captured typed passwords was removed. **Left as is:** once filled, a box's value can be read by the page's own scripts, as in any browser. | `src/preload/tabSecrets.ts` (`fillFrom`, `canFill`, `isVisibleBox`, `sendsToThisSite`), `src/shared/secrets.ts` (`isFillableOrigin`, `isSamePage`), `src/main/browser/SecretStore.ts` (`forPage`, `learnBox`), `src/main/browser/TabManager.ts` (`setAutofill`), `src/renderer/components/PageActions/TabActions.tsx` |
| SEC-006 | Fixed (2026-12-18, owner's decision) | The packaged build is hardened by `scripts/windows/harden.mjs`, run by `build.ps1`. The app is packed into `resources\\app.asar`, with native code beside it in `app.asar.unpacked`. The archive's header hash is written into `Portalogia.exe` (the `INTEGRITY`/`ELECTRONASAR` resource Electron's own packager writes), and Electron's fuses are set: `RunAsNode` off, `EnableNodeOptionsEnvironmentVariable` off, `EnableNodeCliInspectArguments` off, `GrantFileProtocolExtraPrivileges` off, `EnableCookieEncryption` on, `EnableEmbeddedAsarIntegrityValidation` on, `OnlyLoadAppFromAsar` on. Two code changes go with the fuses. First, the app's own pages now load from a scheme of their own, `portalogia-app://app/<page>`, served only from the built pages' folder, because a `file:` page without its extra rights can't load its module scripts. Second, JavaScript code blocks run in an Electron utility process, in a worker thread so the process ends with the script, instead of through `ELECTRON_RUN_AS_NODE`. `build.ps1` then signs every unsigned Windows program file in the build with a code-signing certificate made for this computer (`CN=Portalogia Local Code Signing`, in the user's certificate store, its private key not exportable). `install.ps1` refuses a build in which any program file isn't signed by that certificate, and unchanged since, or by its maker. The build is assembled in `%LOCALAPPDATA%\\Portalogia-Build`, outside the repository, because OneDrive holds large files while uploading them. **Trade-offs:** the first run of a hardened build signs you out of every site once (cookies become encrypted). The certificate isn't trusted by Windows, so SmartScreen still warns; sharing the app beyond this computer needs a certificate from a certificate authority. | `scripts/windows/harden.mjs`, `build.ps1`, `install.ps1`, `smoke.mjs`, `src/main/protocol/appPages.ts`, `appPageFiles.ts`, `src/main/index.ts` (scheme and handler), `src/main/browser/MarkdownCodeRunner.ts` |
| SEC-008 | Fixed (2026-12-18, owner's decision) | Electron updated from 44.5.1 to 44.13.2, the newest 44.x. `npm audit` no longer lists GHSA-jr5w-w6x2-84p9. Updates now go through one script, `scripts/windows/update.ps1` (`npm run update:win`). It moves Electron to the newest release of the major version in use and says when a newer major version is out; runs `npm ci` and `npm audit` (`-StrictAudit` stops on a high or critical advisory in what the app ships); runs the tests; builds, hardens and signs; smoke-tests the built app; and installs it. Each step must pass before the next. **Left as is:** there is no automatic updater, since the app isn't distributed beyond this computer; Electron 45 is out, and moving to it is a separate change. | `package.json`, `package-lock.json`, `scripts/windows/update.ps1` |
| SEC-011 | Fixed (2026-12-18, owner's decision) | What is typed into a private comment or text box no longer reaches the page. The tab preload runs before any of the page's scripts, so the listeners it adds on `window` in the capture phase hear each key first. For a key, a character going in, an IME composition or a paste meant for one of the two editors, they stop the event there (`stopImmediatePropagation`), so no listener the page adds hears it, on `window`, `document` or anywhere else. They then pass it to the editor's own handlers themselves, in normal bubbling order. Typing is the browser's default action, which stopping the event doesn't cancel, so text, the caret, IME, undo and paste work as before. The release of a key pressed in an editor is held back too, even once focus has left it (Enter saving a comment). The editors' handlers are registered with `onPrivate` instead of `addEventListener`. **Left as is:** the page can still tell that something of the app's has focus (its `document.activeElement` is the editor's host), though not what is typed. Moving the editor into an overlay of its own would hide that too. | `src/preload/privateTyping.ts`, `src/preload/tabComments.ts`, `src/preload/tabTextBoxes.ts`, `src/preload/tabZoom.ts` |
| SEC-012 | Fixed (2026-12-18, owner's decision) | The ad blocker no longer runs anything it downloads unchecked. Its lists and script library (`resources.json`, the scriptlets it runs in pages) come from one pinned commit of Ghostery's repository, not the moving `master` branch, each checked against its SHA-256 in `resources/adblock/adblock-lock.json` (`scripts/update-adblock-lists.mjs`); a file that doesn't match stops the build. The engine is built from them at build time and ships inside `app.asar`, under its integrity check and the signed executable. At run time only the plain-text lists are refreshed (https only, 20 MB each, a time limit), and every engine, refreshed or read back from the cache, gets the pinned script library put in, so a tampered list can block or hide the wrong things but can't add a script. A failed refresh keeps the engine in use. The cache moved to its own folder, made for this account only, and the old cache (scripts included) is deleted. `update.ps1` moves the pin to the newest commit on each run. The pin shows the files are the ones fetched when it moved, not that they were safe then: Ghostery signs nothing. |
| SEC-016 | Fixed | Annotation messages now use the saved file's limits (colour channels are whole numbers 0–255, positions must be finite). Loading a saved list drops only an entry that doesn't fit, instead of emptying the list, for comments, highlights, pen strokes and text boxes. | `src/main/browser/parseEntries.ts`; schemas in `CommentController.ts`, `HighlighterController.ts`, `PenController.ts`, `TextBoxController.ts` |
| SEC-017 | Fixed | One helper reads `ELECTRON_RENDERER_URL` and returns nothing in a packaged build. Every place in `src/main` that read it now use the helper, including the chrome window's CSP, which was the one place that didn't check `app.isPackaged`. | `src/main/platform/devServer.ts` |
| SEC-019 | Fixed | A note's web picture is now fetched with a connection whose own DNS lookup accepts public addresses only. The address actually connected to is the one checked, so a DNS answer that changes after the first check can't reach a private address. | `src/main/net/publicOnlyFetch.ts`, `src/main/browser/MarkdownVault.ts:518` |
| SEC-020 | Fixed | Exported stylesheets and scripts are read in pieces and dropped once past 25 MB, rather than read whole first. | `src/main/browser/PageDocumentExporter.ts:118` |
| SEC-021 | Fixed | A suggested image name keeps only an image's own extension (never `.exe`), and a saved name without an image extension gets one from the reply's type. Saved images and every file the page exporter writes now carry Windows' "downloaded from the internet" mark (`Zone.Identifier`). | `src/main/search/imageDownload.ts:24`, `src/main/platform/markOfTheWeb.ts` |
| SEC-023 | Fixed | Theme-change snapshots are written to the app's own `theme-fade` folder (owner-only), not the shared temp folder. Leftovers from a crash are removed the first time the folder is used in each run. | `src/main/windows/ThemeCrossfade.ts:20` |

**Verification:** unit tests (`npm run test:unit`, 504 passed, 10 of them new in `tests/unit/securityFixesDecember.spec.ts`), type checks, and a full e2e run (`npm run test:e2e`, 148 passed, 0 failed, 0 skipped).

**Verification of SEC-002 (2026-12-18):** `tests/unit/localPages.spec.ts` checks which `file:` addresses count as another computer's, across the ways one can be written. `tests/e2e/network-shares.spec.ts` opens the proof-of-concept note from the Evidence section in the app: its requests for the share end with `net::ERR_BLOCKED_BY_CLIENT`, stopped by the app before they're sent.

**Verification of SEC-003 (2026-12-18):** `tests/unit/localPages.spec.ts` (5 tests) checks that an opened page's address reaches its folder, and not the folder above (written as `..`, `%2e%2e`, `%2f`, `%5c`, an absolute path or a drive), a junction leading out, a folder, a missing file or an unknown id. `tests/e2e/local-pages.spec.ts` opens a page in the app: its script reads its own folder's file but not the file above it, a `file:` address or the web; its link and `location` to the web are refused, and its image never reaches the server; once the network button is on, the same page reaches the web without a reload.

**Verification of SEC-005 and SEC-013 (2026-12-18):** `tests/unit/secretStore.spec.ts` checks which origins and pages may be filled, that a box kind is learned once and kept, and that the clipboard helper gets the secret on standard input and falls back when it fails. `tests/e2e/secrets-autofill.spec.ts` (4 tests) checks that nothing fills on load or from a page's own script, that a click or Tab fills its form's visible boxes and a box shown later, and that hidden, transparent, invisible, 1 px, off-screen, framed, cross-site-form, password-in-text-box and other-page boxes stay empty. It also checks the toolbar button. The real clipboard helper was run once on Windows and the three formats were read back.

**Verification of SEC-006 and SEC-008 (2026-12-18):** The hardened build was made with `build.ps1`, and the fuses read back from the executable are as listed. Each protection was then tried on the built app:
- With `ELECTRON_RUN_AS_NODE=1` and `-e`, the app started as itself and didn't run the script.
- A file named in `NODE_OPTIONS=--require` never ran.
- `--inspect=9339` opened no debugger port.
- In a copy, one byte of `out/main/index.js` inside `app.asar` was changed, and the copy refused to start ("ASAR Integrity Violation").
- In a copy, one byte of `Portalogia.exe` was changed, and `install.ps1` refused it (`HashMismatch`) before copying anything.

`scripts/windows/smoke.mjs` started the hardened build on a throwaway profile, and every check passed: the window, a tab of every kind, the terminal's shell (node-pty from `app.asar.unpacked`), and no page refused its own files. `tests/unit/appPages.spec.ts` (3 tests) checks that the app scheme serves only the built pages' folder. `tests/e2e/code-blocks.spec.ts` runs JavaScript blocks (a script, a module, an exit code) in the utility process.

**Verification of SEC-011 (2026-12-18):** `tests/e2e/private-typing.spec.ts` opens a page that records every typing event a site can listen for: on `window` and `document`, capture and bubble, and `document.onkeydown`. With that page open, the test types into a comment, including Backspace and Enter, and into a text box, including a paste. Main receives both saves with exactly what was typed, and the page hears nothing. Typing into the page's own text box afterwards is heard, which shows its listeners work.

**Verification of SEC-012 (2026-12-18):** `tests/unit/adblockLists.spec.ts` (5 tests) checks that a list is refused over http, on an error reply and past its size limit (declared or counted as it arrives), and that a refreshed engine blocks by the downloaded lists while running only the pinned scripts: a list naming a script the library lacks brings none in, an engine read back with swapped-in scripts gets the pinned ones in their place, and with no pinned library there are none. A lock with one changed hash made `npm run adblock:fetch` refuse the file and exit with an error; a changed local list was fetched again. `tests/e2e/adblock.spec.ts` checks the running app stops an ad network's script (`ERR_BLOCKED_BY_CLIENT`). The hardened build holds `adblock/engine.bin` and `adblock/resources.json` in `app.asar`, byte for byte as built, and its smoke test checks the blocker stops an ad network's request.

## Awaiting a decision

These change how the app behaves, add or update dependencies, or need something only you can provide, so they weren't changed.

| ID | The choice to make |
|----|--------------------|
| SEC-014 | Ask for Windows Hello or the Windows password before showing secrets. |
| SEC-015 | How an `http:` page should be marked in the address bar. |
| SEC-018 (CQ-001) | Stop a note outside a vault from reading its folder's parent. Links from such a note to notes and pictures in sibling folders would stop working. |
| SEC-022 | Most of the slowness is inside the `marked` library. Options: try a newer `marked`, or render very large notes as plain text. The app's own link patterns (`structure.ts`) can be fixed too, but one change would stop links whose address contains `(` from being recognised. |
| SEC-024 | Ask before contacting the IP-location and weather services, or keep them on by default. |
| SEC-025 | Run `npm audit fix`, which may raise build-tool versions (`vite` among them), then retest the build. |
| SEC-026 (CQ-002) | Narrow which `https:` hosts app pages may load pictures from. Which ones (favicons, search thumbnails) are needed has to be decided. |
| SEC-027 | Delete the seven tracked `_drive_*.mjs` scratch scripts from the repository. They're your files, so I left them. |

## Evidence

| ID | How it was established |
|----|----------------------|
| SEC-001 | **Demonstrated.** The repo's exporter, run on a test page that overrode `Array.prototype.push`, wrote the page's `payload.js` outside the export folder. The user must export the page, and the target folder must exist. Any kind other than `css` gets a `.js` name; Windows normally runs `.js` files placed in the Startup folder, but I didn't test that. |
| SEC-002 | **Demonstrated up to the request.** In the built app with a temporary profile, opening a note triggered three requests to `file://poc-host.invalid/share/…`: two CSS backgrounds and one SVG image. The test cancelled them, so the network connection and the hash exposure are inferred from how Windows handles such paths. |
| SEC-003 | **Demonstrated** in the same Electron version: a local page read a second local file with both `fetch` and XHR and sent it to a local server. Listing folders failed, so paths must be known or guessed. |
| SEC-004 | **Demonstrated for the lookup.** With a harmless program copied to `python.exe` and `go.exe` in the working folder, starting `python` and `go` ran the copies. If `NoDefaultCurrentDirectoryInExePath` is set, they don't run; this session's shell sets it, and I couldn't confirm whether your normal desktop environment does. The user must still approve a block. |
| SEC-005 | **Demonstrated** with the real preload: an off-screen, transparent box added 500 ms after load was filled and read by the page. The test sent the fill message itself; the call from `SecretsController` was checked by reading. |
| SEC-006 | **Demonstrated.** The fuse values were read from `electron.exe`, and a test cookie's value was found in plaintext in the cookie database. |
| SEC-007 | **Measured** on the pattern: 20 KB 220 ms, 40 KB 826 ms, 80 KB 3.7 s. |
| SEC-008 | Installed version compared with the npm registry. The absence of an updater is by reading. |
| SEC-009 | The path join was run and gave the parent folder; not driven through the app. |
| SEC-010 | **Demonstrated** in a test page using an identical handler. |
| SEC-011 | **Demonstrated** on an equivalent closed shadow root that stops propagation the same way: the page saw every key. |
| SEC-022 | **Measured:** `*a ` repeated to 12 KB took 3 s and 24 KB took 10 s; 16 KB of `[[` took 1.7 s in link extraction; 2,000 nested quotes threw a stack overflow. |
| SEC-025 | From `npm audit`. |
| All others | By reading the code. Not exercised. |

## Dependencies

| Package | Installed | Reaches users? | Note |
|---------|-----------|----------------|------|
| `electron` | 44.13.2 (was 44.5.1) | Yes | Updated: SEC-008. |
| `dompurify` | 3.4.17 | Yes | Both advisories concern `SAFE_FOR_TEMPLATES`, which the app doesn't use. |
| `zod` | 3.25.76 | Yes | GHSA-mrhx-c7xc-m3w5, memory exhaustion on oversized collections. Whether a renderer can trigger it here wasn't traced. The fixed range starts at 4.6.6, a major version up. |
| `vite` | 6.4.5 | No | Critical, for a dev server exposed to the network. `electron.vite.config.ts` sets no host, so it isn't exposed by this config. |
| `cross-spawn`, `tar`, `undici`, others | various | No | Pulled in by ESLint, the licence checker and Electron's installer. |

## Status of earlier findings

| Earlier ID | Status now |
|---|---|
| SEC-001 (Electron 33 end of life) | Fixed by the move to 44, but behind again: SEC-008. |
| SEC-002, SEC-004, SEC-006 (2026-10-06) | Fixed, by reading. SEC-011 above is a smaller remaining leak in the SEC-004 area. |
| SEC-003 (code-run consent) | Fixed. Trust now covers one exact block, and the prompt says when code is cut. SEC-004 above is a different problem. |
| SEC-005 (missing CSP on app pages) | Fixed. The build adds a policy to every app page. |
| SEC-007 (build tooling) | `electron-builder` is gone. Other tooling advisories remain: SEC-025. |
| SEC-008 (unsigned, no fuses) | Fixed: SEC-006. |
| SEC-009 (scratch scripts) | Open: SEC-027. |
| CS-001, CS-002, CS-003, CS-004, CS-005, CS-007, CS-009 | Fixed, by reading. SEC-018 and SEC-019 are what remains near CS-002 and CS-004. |
| CS-006 | Open: SEC-026. |
| CS-008 (drag preview window) | No longer applies; that window is gone. |

## Noted, not counted

- `src/main/index.ts:695`: `TabPageCopied` has no sender check. A page can only trigger a false "copied" notice.
- `src/renderer/components/Terminal/Terminal.tsx:226`: no warning before pasting several lines into the terminal.
- `src/main/terminal/TerminalManager.ts:42`: the terminal inherits the app's whole environment, which in development includes the search key.
- `src/renderer/components/MarkdownViewer/MarkdownReader.tsx:244`: a malformed `%` in a link throws an error. A bug, not a security issue.

## Coverage

| Area | Files | How |
|---|---|---|
| `src/main` | 94 | Read in full |
| `src/preload` | 34 | Read in full |
| `src/shared` | 29 | Read in full |
| `src/renderer` TypeScript, TSX and HTML | 312 | Read in full |
| `scripts/`, `electron.vite.config.ts` | 6 | Read in full |
| `_drive_*.mjs`, `resources/geo` | 9 | Read in full |
| `src/renderer` CSS | 59 | Searched for external URLs, imports and script-like values; none found. Not read line by line. |
| `tests/` | 80 | Searched for local paths, email addresses and process launches; nothing of concern. Not read line by line. |
| `package.json`, `package-lock.json` | 2 | `npm audit` and dependency list |

**Not checked:**

- **`.env` files and Git history for leaked keys.** Session permission rules block commands that touch `.env`, so I did not confirm whether an `.env` file or the search key was ever committed. A search of current `.ts`, `.tsx`, `.js`, `.mjs`, `.ps1` and `.json` files found no hardcoded credentials, and `.gitignore` lists `.env`.
- **`tsconfig*.json`, `eslint.config.js`, `playwright.config.ts`, and the CodeQL query files.** Not reviewed for security.
- **The packaged, installed app.** Tests used the repo's Electron binary and the test build.
