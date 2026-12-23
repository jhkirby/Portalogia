# Portalogia

A Chromium-based desktop browser built with Electron, React, and TypeScript.

## Documentation

All project documentation is in [`docs/`](docs/):

| Document | What it covers |
| --- | --- |
| [User guide](docs/user_guide.md) | How to use Portalogia, written for non-technical users |
| [Features](docs/features.md) | Every feature, grouped by area, each linked to its tests |
| [Design](docs/design.md) | The application's purpose, principles, layout and visual design |
| [Architecture](docs/architecture.md) | Processes, window composition, IPC, state, persistence and the build |
| [Security](docs/security.md) | Threat model, security boundaries, controls and contributor best practices |
| [Testing strategy](docs/testing_strategy.md) | How tests are designed, written and traced to features |
| [Testing log](docs/testing_log.md) | Every test, with its ID, type and the features it covers |
| [Privacy policy](docs/privacy.md) | What Portalogia stores and what it sends over the network |

License files are in [`license/`](license/), and dated security review
reports are in [`security/`](security/).

## Architecture

See [docs/architecture.md](docs/architecture.md) for the full picture. In
brief:

- **`src/main/`** — the Electron main process. `windows/MainWindow.ts` creates
  the single top-level window with secure defaults baked in. `browser/TabManager.ts`
  owns one `WebContentsView` per tab, positioned below the chrome, and is the
  only place that talks to Electron's tab-content APIs directly. `ipc/` and
  `menu/` wire IPC and the application menu to it.
- **`src/preload/`** — the `contextBridge` bridge. Exposes a small
  `window.portalogia` API (see `PortalogiaApi` in `src/shared/ipc-contract.ts`) instead of
  any raw Electron primitive.
- **`src/renderer/`** — the React chrome: tab bar, address bar, back/forward/
  reload. It never touches Node or Electron directly, only `window.portalogia`.
  Actual page content is **not** rendered here — it's the native
  `WebContentsView` the main process draws directly beneath this UI.
- **`src/shared/`** — the IPC contract (channel names, zod request schemas,
  the `PortalogiaApi` interface) and small pure helpers (URL normalization) used by
  both sides of the process boundary.

## Getting started

```
npm install
npm run dev        # launch in development, with hot reload for the chrome UI
npm run typecheck  # tsc --noEmit across main/preload and renderer
npm run build       # production build
```

## Building and installing on Windows

The scripts in `scripts/windows/` build a standalone app and install it for
the current user. They need only Node.js and npm, with no administrator
rights or extra packaging tools.

To update an installed Portalogia, run one script. Close Portalogia, `npm run dev`
and any test run first:

```
npm run update:win    # update Electron, test, build, harden, sign, install
```

Or run the steps on their own:

```
npm run package:win   # build %LOCALAPPDATA%\Portalogia-Build\Portalogia-win32-x64
npm run install:win   # install that build
```

To run the scripts directly, pass `-ExecutionPolicy Bypass`, because Windows
blocks unsigned scripts by default:

```
powershell -ExecutionPolicy Bypass -File scripts\windows\build.ps1
powershell -ExecutionPolicy Bypass -File scripts\windows\install.ps1 -Build -DesktopShortcut
```

**`update.ps1`** does a whole update in order, and stops at the first step that
fails, leaving the installed app as it was:

1. Moves Electron to the newest release of the major version in use, and says
   if a newer major version is out. Moving to a new major version is left to
   you, since it can need code changes.
2. Installs dependencies with `npm ci` and lists known advisories (`npm audit`).
3. Runs the unit tests, plus the end-to-end tests with `-FullTests` (about 16
   minutes).
4. Runs `build.ps1`.
5. Smoke-tests the build (`smoke.mjs`): starts it on a throwaway profile and
   opens a tab of every kind. The end-to-end tests run the unbuilt app, so this
   is the only test of the hardened build.
6. Runs `install.ps1`.

| Option                | Effect                                                         |
| --------------------- | -------------------------------------------------------------- |
| `-SkipElectronUpdate` | Keep the Electron version in `package.json`.                   |
| `-SkipAdblockUpdate`  | Keep the ad-block lists at the commit `adblock-lock.json` pins. |
| `-StrictAudit`        | Stop on a high or critical advisory in a dependency the app ships. |
| `-FullTests`          | Also run the end-to-end tests.                                 |
| `-SkipInstall`        | Build and test, but don't install.                             |
| `-InstallDir`, `-DesktopShortcut` | Passed to `install.ps1`.                        |

**`build.ps1`** typechecks, regenerates `license/THIRD_PARTY_NOTICES.txt`, runs
`electron-vite build`, and assembles `%LOCALAPPDATA%\Portalogia-Build\Portalogia-win32-x64`.
The build goes outside the repository because OneDrive and other sync clients
lock large files while they upload them, which stops the next build. The folder
holds Electron's runtime with `electron.exe` renamed to `Portalogia.exe`. You can
run `Portalogia.exe` from there without installing.

The build is then hardened (`harden.mjs`, SEC-006):

- The app's code and production dependencies are packed into
  `resources\app.asar`, with native code left beside it in `app.asar.unpacked`.
  The archive's hash is written into `Portalogia.exe`, so the app won't start
  if the archive was changed.
- Electron's fuses are set:
  - The executable runs only that archive.
  - It never runs as plain Node (`ELECTRON_RUN_AS_NODE`).
  - It ignores `NODE_OPTIONS` and `--inspect`.
  - `file:` pages get no extra rights. The app's own pages are served from
    `portalogia-app://app/`.
  - Cookies are encrypted. The first run of a hardened build signs you out of
    every site once.
- Every Windows program file that isn't already signed is signed with a
  code-signing certificate for this computer only:
  - It is made on first use, as `CN=Portalogia Local Code Signing` in your
    user certificate store.
  - Its private key can't be exported.
  - It isn't trusted by Windows, so SmartScreen still warns. It is there so
    `install.ps1` can tell that the build hasn't changed since this computer
    made it.

| Option         | Effect                                                    |
| -------------- | --------------------------------------------------------- |
| `-Clean`       | Reinstall dev dependencies with `npm ci` before building. |
| `-SkipChecks`  | Skip the typecheck.                                       |
| `-SkipSigning` | Leave the build unsigned.                                 |
| `-OutputDir`   | Build somewhere else. Everything in that folder is replaced. |

**`install.ps1`** first checks every Windows program file in the build. Each must
be signed with this computer's certificate and unchanged since, or carry its
maker's valid signature. A changed build is refused before anything is copied.
It then copies the build to `%LOCALAPPDATA%\Programs\Portalogia`, adds a Start
Menu shortcut, and adds an entry under Settings > Apps > Installed apps.
Running it again upgrades in place. Close Portalogia first, because the script
won't replace files that are in use.

| Option             | Effect                                                     |
| ------------------ | ---------------------------------------------------------- |
| `-Build`           | Run `build.ps1` first.                                     |
| `-DesktopShortcut` | Also add a desktop shortcut.                               |
| `-InstallDir`      | Install somewhere else (must be empty or a Portalogia install). |
| `-SourceDir`       | Install a build made with `build.ps1 -OutputDir`.          |
| `-AllowUnsigned`   | Install a build made with `-SkipSigning`. A signed file that was changed is still refused. |

**`uninstall.ps1`** is copied into the install folder. Settings > Apps runs it
when you uninstall Portalogia there. It removes the program files, shortcuts,
and the Installed apps entry. Your browsing data in `%APPDATA%\Portalogia` is
kept unless you pass `-RemoveUserData`.

Limitations:

- **Signed only for this computer.** Windows doesn't trust the certificate, so
  SmartScreen may warn you the first time the app runs. Sharing the app with
  other people needs a certificate from a certificate authority.
- **There's no automatic updater.** `update.ps1` updates this computer's copy
  from the repository.
- **`Portalogia.exe` shows Electron's icon.** Changing an exe's icon needs a
  resource editor, which these scripts don't use. The shortcuts use
  Portalogia's icon.

These scripts replace electron-builder, which was removed because of its
build-time advisories (SEC-007).

## Current scope

Portalogia has tabs, workspaces and workspace images, bookmarks, history, find
in page, ad blocking, a PDF viewer, Markdown notes, a terminal, and
annotation tools that work across all of them. The full list, and which
features have tests, is in [docs/features.md](docs/features.md).

Not yet implemented: a permission-request prompt (all site permission
requests except full-screen are denied for now), code signing, and
installers for macOS and Linux.

## Settings and the app password

The wheel at the end of the toolbar opens **Settings**, a popup with six
categories: General, Security, Privacy, Color, Layout and Keybindings. Every
change applies at once and is saved in `settings.json` in the profile folder;
General can export the settings to a file and import them again. The plan
they were built from is [settings.md](settings.md), and
[SETTINGS_CHECKLIST.md](SETTINGS_CHECKLIST.md) records what was built.

On first start Portalogia shows only a password screen: the app password must
be set (typed twice) before any tab, toolbar, menu or shortcut is available.
The password seals the Secrets tab's secrets, and Security can also ask for it
at every start and lock the app when idle. There is no "Forgot password" and
no recovery: deleting `secrets.json` from the profile folder
(`%APPDATA%\Portalogia`) while the app is closed erases the password **and
every secret**, and the next start asks for a new password. Bookmarks, history
and settings are kept.

## Testing

```
npm test           # all tests (builds the app first for the E2E suite)
npm run test:unit  # unit tests only
npm run test:e2e   # end-to-end tests only
```

See [docs/testing_strategy.md](docs/testing_strategy.md) and
[docs/testing_log.md](docs/testing_log.md).

## License and privacy

Portalogia is free for noncommercial use under the
[PolyForm Noncommercial License 1.0.0](license/LICENSE). You may use, copy,
modify, and share it for any noncommercial purpose, but you may not sell it or
use it commercially. Copyright (c) 2026 Joshua H. Kirby.

- [`docs/privacy.md`](docs/privacy.md): what Portalogia stores and what it
  sends over the network (short version: no telemetry, and everything stays
  local).
- [`license/THIRD_PARTY_NOTICES.txt`](license/THIRD_PARTY_NOTICES.txt):
  licenses of the open-source components bundled into the app. Regenerate it
  with `npm run notices`. `build.ps1` does this automatically.

Site tracing's location data: [IP Geolocation by DB-IP](https://db-ip.com),
licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The
databases aren't kept in git: `npm run geo:fetch` downloads the edition pinned in
`resources/geo/geo-lock.json` (checked against its hashes), and `build.ps1` runs it. A fresh clone traces
without countries and networks until it's run once (see `resources/geo/SOURCE.md`).

Ad blocking: the filter lists and script library come from one pinned commit of
[Ghostery's adblocker repository](https://github.com/ghostery/adblocker), each
checked against its hash in `resources/adblock/adblock-lock.json`. `npm run
adblock:fetch` downloads them and builds the engine the app ships, and
`build.ps1` runs it; `npm run adblock:update` (run by `update:win`) moves the
pin to the newest commit. The installed app refreshes only the lists while it
runs, never the scripts.

All three files are copied next to `Portalogia.exe` in Windows builds.
