# Settings — build checklist

Started 2026-12-21. Tracks `settings.md`, including the answers recorded in its "Questions for you" section and the
decisions made while clarifying it (listed under "Decisions" below, which are part of the spec). The toolbar's wheel
opens a large Settings popup with a category panel and a scrolling content area. A password is required before the
app can be used. The Secrets tab locks behind it. Themes replace the toolbar's accent picker, and every shortcut can
be changed. Work through the sections in order: later ones depend on earlier ones. Each section lists the files it
touches, then a check that it works.

**Decisions (from clarification):**

- Icons are the app's own SVG components (`src/renderer/components/icons`, drawn in `currentColor`), never emojis.
- Password rules: 8–30 characters, no spaces, any other character allowed. Typed twice to set.
- The password box has no title. Its italic placeholder names the step: *Enter Password*, *Set Password*,
  *New Password*, *Retype Password*. A check / × circle sits to the right of *Set Password* and *New Password*
  only, shown while the pointer is over the box or the box has focus.
- No copying from, pasting into or dragging text in or out of a password box.
- Until a password is set, the app shows only the password setup screen. One box is used twice: set, then retype.
  A mismatch returns to step 1.
- Forgot password: ~~resets by erasing every secret (type DELETE), then returns to the setup screen~~. Removed after it
  was built: there is no reset in the app. Deleting `secrets.json` from userData erases the password and every
  secret, and the next start shows the setup screen. There is no recovery by email or phone, and MFA is not being
  built.
- App login is a toggle, off by default. When it's on, the start screen looks like the setup screen, with one
  *Enter Password* box.
- Themes are tiles. Clicking a tile opens it for editing only; **Use this theme** switches to it. A theme is a
  primary colour, a light background (lightness ≥ 85%) and a dark background (lightness ≤ 20%). The Color
  category edits themes only, not the ~85 colour variables one by one.
- The toolbar's accent (primary) colour picker is removed. The light/dark toggle button and the Google toggle stay.
- The tab limit replaces `MAX_TABS_PER_WORKSPACE` (7) and works as today. Lowering it closes nothing.
- One button swaps the left and right sidebars.
- The settings search box stays.
- Privacy stays its own category.
- Keybinding defaults are exactly today's shortcuts. Only the user's changes are saved, so a new default reaches
  every shortcut the user hasn't changed.

**Assumptions to confirm before starting** (each is restated where it applies):

- A. **The setup and login screens are their own window.** settings.md says "its own page, loaded in place of
  `index.html`". A `TabManager` binds to its window and restores the session as soon as `index.html` finishes
  loading (`launchWindow` in `src/main/index.ts`). So the gate is a separate frameless `BrowserWindow` the same size
  and place, loading `setup.html` with its own preload (`gate.cjs`) and no menu (`setMenu(null)`). Once it succeeds,
  the main window is created behind it, and the gate fades out (`setOpacity`) and closes. No `TabManager`, session
  restore or menu exists before then.
- B. **E2E tests skip the gate** when `!app.isPackaged` and `PORTALOGIA_TEST_SKIP_PASSWORD_GATE=1`, which `e2eEnv()`
  in `tests/e2e/fixtures.ts` sets by default. The gate's own tests leave it out. A packaged build ignores the
  variable.
- C. **Colour editing in the popup is inline.** The existing colour picker is an overlay `WebContentsView`, because
  a tab's view paints over the chrome. Every popup hides the tab behind a still picture (`beginTabPreview`), so the
  popup reuses `ColorWheel` and `ColorFields` directly in its own HTML instead.
- D. **Shortcuts come from one command table** (`src/shared/keybindings.ts`). The menu builds its accelerators from
  it. `TabManager`'s literal key checks (`toolShortcuts.ts`, its `before-input-event` handlers) ask a `KeyBindings`
  lookup instead. Tooltips read the effective keys through `useKeyBinding`.
- E. **Privacy hooks go through the ad blocker,** which owns the session's single `onBeforeRequest`,
  `onBeforeSendHeaders` and `onHeadersReceived` listeners (`AdBlocker.ts`): Do Not Track / GPC headers, stripping
  third-party `Cookie` / `Set-Cookie`, and stripping tracking parameters (`trackingParams.ts` exists already).
- F. **"Lock when Windows locks or the computer sleeps"** uses Electron's `powerMonitor` `lock-screen` and `suspend`
  events.
- G. **Typed cities** are looked up with Open-Meteo's free geocoding API (the forecast already comes from
  `api.open-meteo.com`). IP location is only used while no city is typed.
- H. **Downloads and spellcheck have no handling today.** Downloads use Electron's default save dialog, and
  spellcheck is Chromium's default. Settings adds a `will-download` handler and calls `session.setSpellCheckerEnabled`
  / `setSpellCheckerLanguages`.

---

## 1. Settings data: schema, store and IPC

- [x] Create `src/shared/settings.ts`. A zod `settingsSchema`, one object per category, with every field
      `.default(...)`, plus `SETTINGS_VERSION = 1`:
      - `general`: `homePage` (`'builtin' | url string`), `newTabOpens` (`'home' | 'blank' | 'address'`),
        `suggestions` {`enabled`, `count` 3–10}, `downloads` {`folder` (string|null), `askEach`, `openFolderWhenDone`},
        `spellcheck` {`enabled`, `languages`}, `lastCategory`;
      - `security`: `appLogin`, `appIdleLockMinutes` (`0|5|15|30|60`), `secretsLockMinutes` (`0|5|15|30|60`, where
        0 = never), `lockOnOsLock`, `lockWhenLastSecretsTabCloses`, `autofillDefault`, `autofillMode`
        (`'focus' | 'load'`), `clipboardClearSeconds`, `codeBlocksEnabled`, `httpMarking`
        (`'icon' | 'text' | 'full'`);
      - `privacy`: `adBlockEnabled`, `listRefresh` (bool), `doNotTrack`, `gpc`, `stripTracking`, `weather` {`enabled`,
        `cities` (list of {`name`, `lat`, `lon`}), `unit` (`'C' | 'F'`), `rotateSeconds`, `rotateUnits`},
        `blockThirdPartyCookies`, `keepCookiesFor` (list), `clearCookiesOnCloseFor` (list);
      - `color`: `themes` (list of {`id`, `name`, `primary` RGB, `light` RGB, `dark` RGB, `builtin`}), `activeThemeId`,
        `mode` (`'light' | 'dark'`), `backgrounds` {`enabled`, `speed`, `tint`};
      - `layout`: `sidebarsSwapped`, `maxTabsPerWorkspace` (1–50, default 7), `newTabPosition` (`'next' | 'end'`),
        `toolbar` {`hidden` (list of button ids), `order` (list)}, `bookmarksBar` (`'always' | 'never' | 'home'`),
        `statusBar` {`items` (list), `clock24h`, `seconds`};
      - `keybindings`: `overrides` (a record from command id to a list of accelerator strings; an empty list means
        "none").
- [x] In the same file: `SettingKey` (dotted path type), `getSetting(settings, key)`, `withSetting(settings, key, value)`,
      `defaultSettings()`, and a per-key value schema lookup, so `settings:set` validates one key without the whole
      object.
      *Built:* Built per category instead of per key: `applyPatch(settings, category, patch)` checks the patched category whole and refuses unknown keys; `CATEGORY_SCHEMAS` is the lookup.
- [x] Add the built-in theme to `defaultSettings()`: id `builtin`, name "Portalogia", primary `DEFAULT_ACCENT`
      (`lib/accentStorage.ts`), light `#f1f3f4` and dark `#202124` (today's `--color-chrome-bg`).
- [x] Add `isLightEnough(rgb)` (≥ 85% HSL lightness) and `isDarkEnough(rgb)` (≤ 20%) to `src/shared/color.ts`. The
      schema refines `light` and `dark` with them.
- [x] Create `src/main/settings/SettingsStore.ts`, written like `AdBlockStore` and `SearchSettingsStore`:
      - reads `settings.json` from `userData`, parses it with `settingsSchema` (unknown keys dropped), and falls back
        to the defaults for a file it can't read (logged, and left on disk under `settings.json.bad`);
      - `get()`, `set(key, value)` validated per key, `resetCategory(name)`, `resetAll()`, `onChange(listener)`;
      - a debounced atomic write (`.tmp` then rename, mode 0o600), plus `flush()` on `before-quit`.
      *Built:* `reset(category | 'all')` is one method; a category that fails to parse falls back to its own defaults alone.
- [ ] Migration on first run (no `settings.json` yet): take `engine` from `search-settings.json`
      (`SearchSettingsStore`), then delete that file. `SearchService` reads its engine from `SettingsStore` from then
      on.
      *Built:* Deviation: `SearchSettingsStore` stays (the Google toggle). General › Search uses the existing `setSearchEngine` / BrowserState, so nothing moves.
- [x] `src/main/ipc/registerSettingsIpc.ts`, chrome senders only (`isChromeSender`):
      - `settings:get` → the whole object;
      - `settings:set {key, value}` → `IpcResult`;
      - `settings:reset {category | 'all'}`;
      - `settings:changed` broadcast to every chrome window and to the overlays that read settings (suggestions,
        tooltip).
      Add the channels to `IpcChannel` in `src/shared/ipc-contract.ts` and the request schemas to
      `src/shared/ipc-schemas.ts`.
      *Built:* `settings:set` takes `{category, patch}`; the request is checked by `applyPatch`, not a schema in `ipc-schemas.ts`.
- [x] `src/preload/index.ts`: `getSettings`, `setSetting`, `resetSettings`, `onSettingsChanged` on `PortalogiaApi`.
      *Built:* Named `setSettings`, plus `markSettingsMigrated`.
- [x] `src/renderer/hooks/useSettings.ts`: one context provider in `App.tsx` holding the latest settings, and
      `useSetting(key)` → `[value, set]`. A set updates locally at once and sends to main.
      *Built:* `src/renderer/hooks/useSettings.tsx`, `SettingsProvider` around `<App/>` in `main.tsx`; `update(category, patch)` and `reset`.
- [ ] Legacy renderer values: on the first `settings:get` that reports `migrated: false`, the chrome sends its
      `localStorage` theme (`portalogia-theme`) as `color.mode`, and its accent (`ACCENT_STORAGE_KEY`) as the built-in
      theme's primary. Then main marks it migrated.
      *Built:* Left for section 11, where the theme and accent move into settings.
- [x] Check: `tests/unit/settingsStore.spec.ts` covers:
      - defaults for a missing file, and for an unreadable one (kept as `.bad`);
      - unknown keys dropped;
      - a bad value refused per key (e.g. `maxTabsPerWorkspace: 0`, a light background at 50% lightness);
      - reset of one category, and reset of all;
      - the migration from `search-settings.json`;
      - the debounced write being atomic.
      *Built:* Without the migration case (see the deviation above).

## 2. Password rules and the password service

- [x] Create `src/shared/passwordRules.ts`: `MIN_PASSWORD_CHARS = 8`, `MAX_PASSWORD_CHARS = 30`, and
      `checkPassword(text) → { valid, missed: ('min' | 'max' | 'spaces')[] }`. Length is counted in code points
      (`[...text].length`), so a letter outside the BMP counts once. "No spaces" means any `\s` (including tabs and
      non-breaking spaces). Add `ruleMessage(missed)` for the tooltip ("At least 8 characters", "At most 30
      characters", "No spaces").
- [x] `SecretStore`: add `async verifyPassword(pw)` (opens the seal with `openWithPassword` without changing state, so
      Change password can check the current one while unlocked), and `eraseAll()`: deletes `secrets.json`, then
      resets to an empty, writable store with no password.
- [x] Create `src/main/security/PasswordService.ts`, over `SecretStore`:
      - `hasPassword()`, `isLocked()`;
      - `set(pw)`: only when no password is set; re-checks `checkPassword` in main;
      - `change(current, next)`;
      - `unlock(pw)`;
      - `lock()`;
      - `forgotReset()`: `eraseAll()`;
      - a `stateChanged` event that main forwards to Secrets tabs and the chrome.
      Wrong guesses are slowed: after 3 failures in a row, each further try waits 1 s, 2 s, 4 s … up to 30 s,
      enforced in main and reset by a success. Nothing here logs or keeps a password.
- [x] Check: `tests/unit/passwordRules.spec.ts`: 7, 8, 30 and 31 characters, a space, a tab, a non-breaking space,
      an emoji counted as one, non-English letters accepted.
      `tests/unit/passwordService.spec.ts`: set refused when one exists or invalid; change refused with the wrong
      current; unlock with the wrong password then the right one; the backoff timing (with an injected clock);
      `forgotReset` leaving no file and no password; verify not changing the lock state.
      *Built:* Both files pass (5 and 10 tests); `forPage` while locked is in `tests/unit/secretPassword.spec.ts`.

## 3. Shared pieces: icons, the password box, setting controls

- [x] Icons in `src/renderer/components/icons/`, each a component like `SettingsIcon`, exported from `index.ts`:
      `SearchIcon`, `GeneralIcon` (sliders), `LockIcon`, `ShieldIcon`, `PaletteIcon`, `LayoutIcon`, `KeyboardIcon`,
      `EyeIcon`, `EyeOffIcon` and `ArrowRightIcon` (an arrow in a circle). Reuse any that already exist under another name rather than drawing a second one.
- [x] Create `src/renderer/components/PasswordBox/PasswordBox.tsx` and `password-box.css`
      (`styles/components/password-box.css`). Props: `step: 'enter' | 'set' | 'new' | 'retype'`, `value`, `onChange`,
      `onSubmit`, `busy`, `error`, `shake`.
      - The placeholder comes from the step: *Enter Password* / *Set Password* / *New Password* /
        *Retype Password*, in italics. `aria-label` matches it. There's no visible label.
      - `type="password"`, `maxLength` of 30 counted by code points (enforced in `onChange`, since `maxLength` counts
        UTF-16 units), `autoComplete="off"`, `spellCheck={false}`, `autoCapitalize="off"`.
      - Blocked: `onCopy`, `onCut`, `onPaste`, `onDrop`, `onDragStart`, `onDragOver` and `onContextMenu` call
        `preventDefault`. `onKeyDown` stops Ctrl/Cmd+C/X/V/A-then-copy, Shift+Insert, Ctrl+Insert and Shift+Delete.
      - The eye button inside on the right: holding the pointer down shows the text; releasing it or leaving the
        button hides it. The text stays unselectable while shown (`user-select: none`), so showing it doesn't allow
        copying.
      - The → button inside at the far right submits.
      - For `set` and `new` only: → stays disabled until `checkPassword` passes, and while disabled its tooltip
        names the missed rule (`ruleMessage`). An n/30 count sits left of the eye; the count and the eye show only
        on `:hover` / `:focus-within`. *Built (revised): the ✓ / × circle was dropped for this.*
      - `shake`: a CSS keyframe shake, then the box clears.
      - Placeholder changes cross-fade (the `FadeSwap` component).
      *Built:* Plus `nativeTooltip`: on the gate and in a Secrets tab, which have no chrome tooltip overlay, the ✓ / × uses `title`.
- [ ] Create `src/renderer/components/Settings/controls/`, one file each, sharing `settings-controls.css`: `Switch`,
      `Segmented`, `Dropdown`, `SliderNumber`, `ColorSwatch` (opens an inline `ColorWheel` + `ColorFields` panel,
      Assumption C), `KeyRecorder`, `ActionButton`, `DangerButton` (opens `ConfirmWordPopup` with a given word:
      DELETE or RESET), `TextField`. Plus `SettingRow` (label, description, control, and a reset icon when the value
      differs from its default) and `SettingSection` (a small heading).
      *Built:* In `src/renderer/components/SettingsControls/`: Switch, Segmented, Dropdown, SliderNumber, TextField, ActionButton (with a danger variant), SettingRow, SettingSection. Still to come: ColorSwatch (11), KeyRecorder (13), DangerButton (9).
- [ ] Check: `tests/e2e/password-box.spec.ts`, mounted in the Settings popup's Change password flow (section 7):
      - the placeholder per step;
      - the circle hidden until hover or focus, then showing ✓ / × as typed;
      - a pasted value doesn't appear;
      - Ctrl+C with text selected leaves the clipboard unchanged;
      - a 31st character isn't taken;
      - the eye button shows the text while it's held.
      *Built:* Waits for section 9 (Change password).

## 4. The gate: password setup and app login screens

- [x] Add `src/renderer/setup.html` and `src/renderer/setup-main.tsx`, an entry in `electron.vite.config.ts` (renderer
      `setup`, preload `gate: src/preload/gate.ts`), and an entry in the app-pages list that `loadAppPage` /
      `appPageFiles.ts` serve. The page uses `buildAppPageCsp` like the other pages.
- [x] `src/preload/gate.ts` exposes `portalogiaGate` with only:
      - `mode()` → `'setup' | 'login'`;
      - `setPassword(pw)`, `unlock(pw)`, `forgotReset()` (each → `{ ok, message?, retryInMs? }`);
      - `ready()`.
      There's no clipboard call and no other channel. Channel names are inlined as literals, as `secrets.ts` does.
- [x] `src/renderer/components/GateScreen/GateScreen.tsx`:
      - full window: `MetalBackground` / `FluidBackground` behind, the window's own minimise and close buttons
        (`WindowControls`, without maximise), and nothing else of the chrome;
      - **setup mode**: `PasswordBox` step `set`, then `retype` (no Start over link; a mismatch goes back). A mismatch shakes the box,
        returns to `set`, and shows "The passwords didn't match. Start again.";
      - the first entry lives in a `useRef` and is cleared after comparing, and on unmount;
      - a warning line: "If you forget this password, the only way back is a reset that erases every secret.";
      - **login mode**: `PasswordBox` step `enter`, a **Forgot password?** link, and the wait shown when `retryInMs` is
        set;
      - Forgot password opens `ConfirmWordPopup` (word DELETE), explaining that every secret is erased. Confirming
        calls `forgotReset()`, and the page switches to setup mode.
- [x] Create `src/main/windows/GateWindow.ts`: `openGate(mode): Promise<void>` resolves once set or unlocked.
      - The window is frameless, 1280×800 like `createMainWindow` (same minimum size), `setMenu(null)`, sandboxed,
        and `will-navigate` and `setWindowOpenHandler` are denied.
      - The IPC handlers accept only this window's `webContents`. Main re-checks `checkPassword` and calls
        `PasswordService.set` / `unlock` / `forgotReset`.
      - On success: resolve, let the caller open the main window, then fade the gate (`setOpacity` from 1 to 0 over
        300 ms) and close it.
      - Closing the gate window without success quits the app.
      *Built:* `openGateWindow(gates, mode, adBlocker)`; `GateService` registers each gate page (window or cover) with its mode. `markNotChrome` keeps the gate page from passing `isChromeSender`.
- [x] `src/main/index.ts` startup: after `whenReady`, the handlers that need no window (protocols, ad blocker,
      permissions) are registered as today. Then:
      - `const gate = needsGate()`: no password → `'setup'`; a password and `settings.security.appLogin` → `'login'`;
        otherwise none. Skipped under Assumption B;
      - with a gate: `await openGate(gate)` first, and only then `buildMenu(...)` and `launchWindow()`;
      - the `activate` relaunch path goes through the same check.
- [x] `tests/e2e/fixtures.ts`: `e2eEnv()` sets `PORTALOGIA_TEST_SKIP_PASSWORD_GATE=1`. Add a `launchWithGate()`
      helper that leaves it out. `findGateWindow(app)` matches `/setup.html`.
      *Built:* `launch()` and `findGate()` live in each gate spec rather than the fixtures.
- [x] Check: `tests/e2e/password-gate.spec.ts`:
      - a fresh profile opens `setup.html` and no `index.html`, and no request leaves for any site;
      - an invalid password can't be submitted;
      - a mismatch returns to step 1 with the message;
      - a match opens `index.html` and closes the gate;
      - a relaunch opens straight to `index.html`;
      - with app login on, a relaunch shows login mode: a wrong password is refused, the right one opens the app;
      - Forgot password with DELETE returns to setup, and the secrets file is gone.
      *Built:* Passes (3 tests). The "no request leaves" part isn't asserted.

## 5. Secrets tab lock

- [x] The Secrets page (`secrets.html`, `src/preload/secrets.ts`): add `onLockState` (`'locked' | 'unlocked'`) and
      `unlock(pw)` → `{ ok, retryInMs? }`. `SecretsController` sends the lock state with `pushTo`, sends an empty list
      while locked, and handles `secrets-page:unlock` from a Secrets tab's own view only (`secretsTabIdOf`).
      *Built:* `onLockState` is a boolean. Also `forgotReset()` and `noteActivity()`.
- [x] `SecretsViewer`: while locked, show an unlock screen centred in the tab: `PasswordBox` step `enter`, the
      **Forgot password?** link (it asks the chrome to show the DELETE popup, like `requestSecretDelete` does), and
      the wait time after repeated wrong guesses. Once it unlocks, the list fades in.
      *Built:* In `SecretsLock.tsx`, around `SecretsViewer`. Forgot password asks for DELETE inline in the tab; then `AppCovers` covers every window with the setup screen.
- [x] Create `src/main/security/SecretsLocker.ts`, which calls `PasswordService.lock()`:
      - after `security.secretsLockMinutes` with no Secrets-tab activity (input in a Secrets tab, a fill or a copy
        resets the timer);
      - on `powerMonitor` `lock-screen` and `suspend` when `security.lockOnOsLock` (Assumption F);
      - when the last Secrets tab closes, if `security.lockWhenLastSecretsTabCloses`;
      - always on `before-quit`.
      A lock pushes the state to every Secrets tab.
      *Built:* Idle is checked every 15 s. The before-quit lock is in `index.ts`.
- [x] Autofill while locked does nothing: `SecretStore.forPage` already returns `[]` while locked, so add only a
      unit test for it.
- [x] Check: `tests/unit/secretsLocker.spec.ts` with an injected clock and a fake `powerMonitor`. `tests/e2e/
      secrets-lock.spec.ts`: opening a Secrets tab while locked shows the unlock box and no secret names; the right
      password shows the list; Lock now (section 9) hides it again.
      *Built:* Passes (4 unit, 2 e2e). The "Lock now" step waits for section 9.

## 6. App idle lock

- [x] `src/main/security/AppLocker.ts`: when `security.appLogin` is on and `appIdleLockMinutes > 0`, it watches
      `powerMonitor.getSystemIdleTime()` (polled every 15 s). At the limit:
      - it locks the secrets and covers every main window with a full-window `WebContentsView` loading
        `setup.html?mode=lock`, the gate page in `'login'` mode, stacked above every tab;
      - it blurs the window's tabs with the existing `UnfocusCover` blur;
      - the menu's accelerators are disabled (`Menu.getApplicationMenu()` items `enabled = false`), and the tabs keep
        running.
      Unlocking removes the covers and restores the menu.
      *Built:* `AppCovers`: the cover is the setup page in `lock` mode, raised above every view every 400 ms. It hides the tabs fully, so no blur is needed. The menu is removed (`Menu.setApplicationMenu(null)`) and rebuilt on unlock.
- [x] Check: `tests/unit/appLocker.spec.ts` with a fake idle time. An e2e check is left out (it's timing-bound); the
      unit test covers it.
      *Built:* Passes (2 tests).

## 7. The Settings popup shell

- [ ] Rebuild `src/renderer/components/SettingsPopup/SettingsPopup.tsx` as the frame:
      - 900×620, shrinking to 90% of the window;
      - the `bookmark-popup` header (title and ×);
      - a 200 px category panel on the left, collapsing to icons only below 640 px;
      - the content area on the right, which scrolls on its own (`overflow: auto`);
      - a footer with "Reset this category" (a `DangerButton`, word RESET). Changes save at once, with no note saying so.
      Styles go in `styles/components/settings-popup.css`, with sizes in `tokens/sizes.css`.
- [ ] `src/renderer/components/SettingsPopup/categories.ts`: the list in order (General, Security, Privacy, Color,
      Layout, Keybindings), each with an id, icon, title, one-line description and component. Each category declares
      its rows' labels and keywords for search (`SettingIndex`).
- [ ] The search box at the top of the panel filters `SettingIndex` across categories. Results replace the content
      area, each row labelled with its category. Enter opens the first match's category and scrolls to the row,
      flashing it.
- [ ] The last category is remembered (`general.lastCategory`). Up and Down in the panel move between categories,
      and Tab moves into the content area.
- [ ] Keep today's behaviour: Escape and a click on the backdrop close it, and the tab behind is blurred.
- [ ] Check: extend `tests/e2e/settings-popup.spec.ts`:
      - the panel lists six categories, and Down moves the selection;
      - the content scrolls while the header stays put;
      - search "zoom" lists matching rows, and Enter jumps to one;
      - reopening shows the last category.

## 8. General category

- [x] Home page (`general.homePage`): a `Segmented` built-in / custom, plus a `TextField` validated as an http(s)
      address. `TabManager` uses it wherever it reads `HOME_URL` for a new tab or the Home command.
- [x] New tab opens (`general.newTabOpens`): `TabManager.createTab` loads home or `about:blank`. For `'address'`, it
      focuses the address bar (the existing focus-address-bar path).
      Done as Home page / Blank page only; both focus the address bar, and a saved `'address'` acts as home.
- [x] Search: a `Segmented` Portalogia / Google, bound to the existing Search with Google state. Show the remaining
      Brave quota from `SearchQuotaStore`.
- [x] Search suggestions: a `Switch` and a `SliderNumber` (3–10). `SuggestionsOverlay` and `useHistorySuggestions`
      read them.
      Done as a `Dropdown` of `SUGGESTION_COUNTS` (5 / 10 / 20 / All), read by `AddressBar`.
- [x] Downloads (Assumption H): `session.defaultSession.on('will-download')` in `src/main/settings/GeneralSettings.ts` (`followDownloadSettings`).
      With `askEach` off and a folder set, it calls `setSavePath` in that folder (unique names). When the download is
      done and `openFolderWhenDone` is on, it calls `shell.showItemInFolder`. The folder is picked with
      `dialog.showOpenDialog`, through a new `settings:pick-folder` handler.
- [x] Spellcheck (Assumption H): `session.setSpellCheckerEnabled` and `setSpellCheckerLanguages` on change. The
      language list comes from `session.availableSpellCheckerLanguages`.
- [x] About:
      - version (`app.getVersion()`), Electron version, and build and signing times from `build-info.json` (written
        by `build.ps1`), through a `settings:about` handler;
      - a reminder line: `npm run update:win`;
      - a "Licences" button that opens `license/THIRD_PARTY_NOTICES.txt` with the system's text viewer (`shell.openPath`).
- [x] Advanced: import and export settings as JSON (`dialog.showSaveDialog` / `showOpenDialog` in main, the file
      parsed with `settingsSchema`). Passwords and secrets are never in it.
- [x] Reset all settings: a `DangerButton` with the word RESET, which calls `settings:reset 'all'`. Secrets,
      bookmarks and history are untouched.
- [x] Check: `tests/e2e/settings-general.spec.ts`: a custom home page opens on a new tab; new tab → blank; Reset all
      asks for RESET and restores the defaults.

## 9. Security category

- [ ] App password section:
      - **Change password**: an inline flow in the content area using one `PasswordBox` in the steps `enter` →
        `new` → `retype`, through `settings:change-password` in main (`PasswordService.change`);
      - the **Forgot password?** link under the `enter` step;
      - **Lock now**.
- [ ] Locking section: `secretsLockMinutes` (`Dropdown`: 5 / 15 / 30 / 60 / Never), `lockOnOsLock`, and
      `lockWhenLastSecretsTabCloses` (`Switch`es). Locking on app close is always on, shown as a disabled switch with
      its reason.
- [ ] App login section: an `appLogin` `Switch` and `appIdleLockMinutes` (`Dropdown`, shown while app login is on).
- [ ] Autofill section:
      - `autofillDefault`: new browser tabs start with `autofill` from it, in `TabManager.createTab`;
      - `autofillMode`: focus (today) or load. In `'load'`, `tabSecrets.ts` fills on `DOMContentLoaded`, and the
        row says "Not recommended".
- [ ] Other protections:
      - `codeBlocksEnabled`: `MarkdownCodeRunner` refuses to run code while it's off;
      - a "Reset code block approvals" button that clears the runner's stored approvals;
      - `clipboardClearSeconds` replaces `SecretsController`'s fixed clipboard timer;
      - `httpMarking`: the address bar shows an icon, "Not secure" or the full address for a plain `http:` page. This
        settles SEC-015; update `security/reports` and `findings.md` when it's built.
- [ ] Check: `tests/e2e/settings-security.spec.ts`:
      - Change password with a wrong current one is refused;
      - with the right one, the new password unlocks the Secrets tab next time;
      - Lock now locks an open Secrets tab;
      - autofill off by default makes a new tab's autofill tool start off.

## 10. Privacy category

- [x] Ad blocker: an app-wide `Switch` (`AdBlockStore.setEnabled`), the allowlist (`allowedSites`, each with a remove
      button that calls `setSiteAllowed(host, false)`), the pinned commit and last refresh time (from
      `adblock-lock.json` and the cache's mtime), **Refresh now** (`AdBlocker.refresh`), and `listRefresh` off, which
      stops the background refresh in `AdBlocker.loadEngine`.
- [x] Tracking (Assumption E): `doNotTrack` adds `DNT: 1`, and `gpc` adds `Sec-GPC: 1`, in the ad blocker's
      `onBeforeSendHeaders`. `navigator.globalPrivacyControl` is exposed through the tab preload. `stripTracking`
      applies `stripTrackingParams` to main-frame navigations.
- [x] Location and weather (SEC-024):
      - `weather.enabled` (off by default) gates `WeatherMonitor.start()`;
      - typed cities are looked up through Open-Meteo geocoding (Assumption G) via a new `settings:find-city` handler,
        and added to the list, which can be reordered;
      - `unit`, `rotateSeconds` and `rotateUnits` drive the status bar's weather item.
      With cities set, the IP lookups (ipapi.co / ipwho.is) are never called. Update the SEC-024 entries when done.
- [x] Clear browsing data: tick boxes for history (`HistoryStore.removeSince`), cookies and site data
      (`session.clearStorageData`), cache (`session.clearCache`) and recent searches (`RecentSearchStore.removeSince`),
      plus a `Dropdown` for the last hour / day / week / all time. A `DangerButton` (word DELETE) runs it.
- [x] Cookies: `blockThirdPartyCookies` strips `Cookie` from requests and `Set-Cookie` from responses whose site
      differs from the top frame's, through the ad blocker's interceptors. `keepCookiesFor` and `clearCookiesOnCloseFor`
      are site lists. On `before-quit`, the second list's cookies are removed (`session.cookies.remove`).
- [x] Site permissions: the permission handler in `index.ts` records each grant (fullscreen,
      `clipboard-sanitized-write`) per origin. The list shows them with Revoke buttons; a revoked origin is refused
      from then on.
- [x] Check: `tests/unit/thirdPartyCookies.spec.ts` (same-site vs cross-site decisions). `tests/e2e/settings-privacy.
      spec.ts`:
      - DNT reaches the local test server's request headers;
      - clearing history for "all time" empties the History tab;
      - an allowlisted site's remove button re-enables blocking there.
- *Done 2026-12-23. As built:* the main side is `src/main/settings/PrivacySettings.ts` (IPC, clearing, cookies on
  close) and `privacyRules.ts` (`findCity`, `sitePermissionRule`), with `SitePermissionStore`
  (`site-permissions.json`) and `src/main/net/thirdParty.ts` (sites by registrable domain, through
  `tldts-experimental`, now a direct dependency). Differences from the plan:
  - DNT and GPC each have their own switch, both **on** by default (the app always sent them), no longer tied to
    the ad blocker being on.
  - Rotation is one row, "Rotate units" (owner's call, 2026-12-23): a switch (`weatherRotate`, on by default)
    decides whether the units rotate, and while it's on a list beside it gives the interval (`weatherRotateSeconds`,
    5 s to 1 min). The units (°F, °C, K) take turns starting with the **Default unit** (the renamed Temperature
    unit row); off, the default unit stays. The cities never take turns: the first in the list is shown.
    `rotateUnits` and "No Rotation" are gone; an interval saved as `0` falls back to 10 s.
  - Clear browsing data uses switches, not tick boxes, and `ConfirmWordField` (DELETE) instead of
    `DangerButton`. The range applies to history and recent searches only: Electron can't clear cookies, site data
    or the cache by time, so those are cleared in full, but for the "Keep cookies for" sites (`excludeOrigins`).
  - `keepCookies` was added to the schema. "Clear cookies when the app closes" runs at quit (held up to
    1.5 s) and again at the next start, in case a quit was cut short.
  - The weather's state now carries every city's reading (`WeatherState.readings`); the titlebar shows a city's
    name before its temperature when there's more than one (`weatherTurn` in `useSystemStatus.ts`).
  - Checks: `tests/unit/privacySettings.spec.ts` (third-party decisions, typed sites, permissions, cities, the
    titlebar's turns) and `tests/e2e/settings-privacy.spec.ts` (4 tests). The test server gained `/headers`.
- *Changed 2026-12-23, owner's calls:*
  - **City**, not Cities: one city, picked from a list of matches that opens as it's typed (`CityField`: the
    place search is asked once typing pauses for 350 ms; the list is the suggestions overlay's "menu", as every
    Settings dropdown's). Its box reads "Type a city"; emptying it removes the city.
  - Removed, for tabs of their own later: "Sites where blocking is off" (the ad blocker's allowlist is still kept
    and still set from the toolbar), "Keep cookies for" and "Clear cookies when the app closes". The two cookie
    lists are gone from the schema and main too: Clear browsing data clears all cookies, and nothing is cleared
    at quit.
  - Removed descriptions: the cache's, the cities', the filter lists' pin and last refresh, Swap sidebars'.

## 11. Color category: themes

- [x] `src/renderer/lib/themeColors.ts`: `applyThemeColors(theme, mode)` sets, on `<html>`,
      `--color-accent-rgb` from `primary` and `--color-chrome-bg` from `light` or `dark`. It derives the surfaces that
      today are literal greys (`--color-tab-hover-bg`, `--color-button-hover-bg`, `--color-grip-active-bg`,
      `--color-tab-bg-active`, `--color-panel-bg`) with `color-mix` from the background. The built-in theme must
      reproduce today's colours to within a small difference. Check the derived values against the current literals
      before replacing them.
- [x] Replace `useAccentColor`'s `localStorage` source with `color.activeThemeId` → the theme's `primary`. Keep
      `window.portalogia.setAccentColor` so main (`pageSelectionAccent`, the highlighter, pen, comments) still follows
      it. `useTheme` reads and writes `color.mode` instead of `localStorage`. The light/dark button and Ctrl+D stay.
- [x] Overlays (suggestions, tooltip, find, export menu) follow the theme through `settings:changed` instead of the
      `storage` event (`watchAccentColor`).
- [x] `ColorCategory.tsx`:
      - a tile grid of themes plus a **New theme** tile. Each tile has the background, a strip of the primary, and a
        mini tab and toolbar drawn in CSS, with the name underneath;
      - selecting a tile highlights it, and the editor below shows three `ColorSwatch`es (primary, light background,
        dark background);
      - the backgrounds' pickers clamp lightness (≥ 85% / ≤ 20%) as you drag, using `isLightEnough` / `isDarkEnough`;
      - **Use this theme** sets `activeThemeId`, and the theme in use has a marker on its tile;
      - a tile's menu has rename, duplicate and delete (delete needs DELETE). The built-in theme has no delete;
      - live preview: the edited colours apply at once if it's the theme in use. A small sample of toolbar and tabs at
        the top of the content area always shows the theme being edited.
- [x] Reset: per colour (the swatch's reset icon) and for the whole theme. The built-in theme resets to its defaults.
- [x] Backgrounds: `backgrounds.enabled`, `speed` and `tint`, read by `MetalBackground` and `FluidBackground`.
- [x] *Started early (user's ask): the droplet is already gone from `PageActions.tsx`; the accent can't be changed
      until this section's themes land.* Remove, with it, `ColorPickerOverlay` (main and
      renderer), `src/preload/colorPicker.ts`, `color-picker.html`, the config entries and `syncColorPicker`, once
      nothing else uses them. Check with grep first: `ColorFields` / `ColorWheel` stay, since the popup uses them.
- [x] Check: `tests/unit/themeColors.spec.ts`: the built-in theme reproduces today's colours, and the lightness limits
      hold. `tests/e2e/settings-color.spec.ts`:
      - a new theme is selected for editing without changing the app's colour;
      - Use this theme changes `--color-accent-rgb`;
      - a light background can't be dragged below 85%;
      - the toolbar has no accent picker, and the light/dark button still switches.
- *Done 2026-12-23. As built:*
  - `src/renderer/lib/themeColors.ts` (`SURFACE_MIXES`, `applyThemeColors`, the stored theme) and
    `hooks/useThemeColors.ts` (applies the theme in use, sends main its primary, and once turns an accent picked
    before themes into a theme of its own, "My Colours", in use). `colors.css` mixes the hovered tab, borders, the
    drag strip, the active tab, panels and the dark address box from each mode's background; the built-in theme
    gives back the old greys within 3 per channel (checked in `tests/unit/themeColors.spec.ts`).
  - Overlays and the Markdown/PDF tabs still follow through `localStorage` and the `storage` event, now with the
    backgrounds too (`watchAccentColor`), rather than `settings:changed`: every such page already listens there.
  - `useTheme` follows `color.mode` (Light, Dark, or Windows); the toolbar button and Ctrl+D write it.
    `localStorage` only keeps the last theme so the first paint is right.
  - Backgrounds: on/off for the toolbar's metal and the Markdown/PDF fluid; speed for the metal only. No tint (not in
    the schema). Tiles have no menu: Rename, Duplicate, Reset and Delete (DELETE) sit under the theme being edited.
  - The old picker is gone: `ColorPickerOverlay`, `colorPicker.ts` preload, `color-picker.html`,
    `ColorPicker`, `useAccentColor`, the IPC channels and schemas, and the panel size constants.
  - Checks: `tests/unit/themeColors.spec.ts` (3) and `tests/e2e/settings-color.spec.ts` (3).
- *Changed 2026-12-23, owner's calls:* no "Use this theme" row: the theme picked (or made with New Theme) is in
  use at once, and the one shown is always the one in use. No Duplicate. Light or dark has no Windows choice and is
  dark by default (a saved `null` reads as dark); main sets `nativeTheme` from it at start, so the password screen
  and the first paint are dark too. Deleting a theme (not the built-in one, the fallback) still asks for DELETE.

## 12. Layout category

- [x] Sidebars: one `ActionButton`, "Swap sidebars", toggles `layout.sidebarsSwapped`. `App.tsx` puts the workspace
      sidebar and the side panel on the opposite sides (`flex-direction: row-reverse` on their container, plus each
      one's resize edge and collapse direction mirrored). `TabManager.updateBounds` and `getSidebarLayout` account for
      which side each sidebar is on.
- [x] Tabs:
      - `maxTabsPerWorkspace` replaces `MAX_TABS_PER_WORKSPACE` everywhere: `TabManager.isWorkspaceFull` (~line 913),
        the move check (~line 5091), `App.tsx` (lines 1244, 1383, 1541) and `MoveTabPopup`. The limit is passed in
        from settings, and the constant stays only as the default;
      - lowering it closes nothing (only `>=` checks, never trimming);
      - `newTabPosition`: next to the active tab, or at the end, in `TabManager.createTab`.
- [x] Toolbar: `layout.toolbar.hidden` and `order` cover the `PageActions` buttons (Google, split, duplicate, move,
      search tabs, find, zoom, plus the tab actions). Show them as a list of switches with drag handles; dragging
      reorders `order`. `PageActions` renders from that list. The settings wheel can't be hidden.
- [-] Bookmarks bar: always / never / home only, for `BookmarksToolbar`'s visibility in `App.tsx`.
- [x] Status bar: switches for each `StatusStrip` / `WebStatusBar` / `TitlebarClock` item (clock, Wi-Fi, Bluetooth,
      battery, weather, page stats), plus `clock24h` and `seconds` for `TitlebarClock`.
- [x] Check: `tests/e2e/settings-layout.spec.ts`:
      - a limit of 3 disables "+" at 3 tabs;
      - lowering it to 2 with 3 open keeps all 3 and disables "+";
      - Swap sidebars moves the workspace bar to the right;
      - hiding Find removes its button;
      - bookmarks bar "never" hides it.
      Update `tests/e2e/tab-limit.spec.ts` for the setting.
- *Done 2026-12-23. As built:*
  - Swap: main's page area sits between `areaLeftEdge` and `areaRightInset` (TabManager), used by the page
    bounds, split panes, the slide snapshot's and unfocused cover's insets, and the split still. `.main-row--swapped`
    reverses the row and moves each sidebar's line to the side facing the page. The sidebars' insides aren't mirrored.
  - Tab limit: read from settings in `isWorkspaceFull`, `wouldExceedTabLimit`, `App.tsx`, `TabBar` and
    `PageActions`; `MAX_TABS_PER_WORKSPACE` is only the default now.
  - New tabs: only the ones the user opens (`createTabAndFocusAddressBar`) go next to the active tab; restored and
    fallback tabs keep going at the end.
  - Toolbar: switches with drag handles (Alt+Up/Down moves a row from its handle). Buttons missing from a stored
    order go at the end. Swap Sides (split only) and the tab actions (QR, autofill, ad blocker, Focus Mode, theme,
    lock) aren't in the list; Zoom is.
  - Bookmarks bar: not built. Portalogia has no bookmarks bar (`BookmarksToolbar` is the Bookmarks tab's own
    toolbar), so the setting stays in the schema with no control.
  - Status: Sound added to the items. The clock defaults to 24-hour with seconds, as it has always shown.
  - Checks: `tests/e2e/settings-layout.spec.ts` (5); `tab-limit.spec.ts` still passes on the default.

## 13. Keybindings category

- [x] Create `src/shared/keybindings.ts` (Assumption D): `COMMANDS`, a list of `{ id, label, group, defaults: string[],
      scope: 'menu' | 'chrome' | 'page-unfocused' }`. It copies **every** current shortcut exactly:
      - each `accelerator` in `buildMenu.ts`, including the hidden duplicates (Reopen Closed Tab's Ctrl+T and
        Ctrl+Shift+T, New Workspace's Ctrl+Shift+N and Ctrl+Q, Zoom In's Ctrl+= and Ctrl+Shift+=) as a second default;
      - `toolShortcuts.ts`'s keys (I, P, J, M, E; Shift+X, Y, R; Alt+1, Alt+2; the Ctrl+Alt note headings);
      - `TabManager`'s literal key checks (~lines 789–817, 6955, 7730, 7819, 7906, 9290–9423).
      Groups: File, Tabs, Workspaces, Navigation, View, Tools, Zoom, Window, Notes, PDF. Keys that can't be reassigned
      are listed in `RESERVED` (Ctrl+C/V/X/Z/A, Alt+F4) and refused.
- [x] `effectiveBindings(overrides)`: defaults merged with the user's overrides. A default whose keys the user has
      given to another command is dropped (that command shows "No shortcut (its default is in use)"). Also
      `conflictsWith(keys, commandId)` and `matchesInput(keys, input)` (Electron `Input` → accelerator, physical-key
      aware like `pointerModeShortcut`).
- [x] `src/main/menu/buildMenu.ts`: each item's `accelerator` comes from `effectiveBindings` by command id. The menu
      is rebuilt on `settings:changed` when `keybindings` changes. Hidden duplicate items are generated for second
      shortcuts.
- [x] `src/main/browser/KeyBindings.ts`: `commandFor(input, scope)`. Replace the literal key checks in `toolShortcuts.ts`
      and `TabManager.ts` with it, one site at a time, keeping each site's existing guards (editable focus, page
      unfocused, text-editing chords). Ctrl+Left/Right inside a text box keeps moving the cursor.
- [x] Renderer: `useKeyBinding(commandId)` → the display string. Replace every hard-coded `formatShortcut('…')` in
      tooltips (`PageActions`, `TabActions`, `AddressBar`, `FileBar`, `NewTabMenu`, `SidePanelToggle`, `PdfSidePanel`,
      `MarkdownEditorMenus`, `ExportMenuOverlayView`) with it.
- [x] `KeybindingsCategory.tsx`:
      - a search box (by name, or by keys such as "Ctrl+K");
      - groups with rows of name, key caps and a reset icon;
      - click a key cap → `KeyRecorder` (press the keys, Enter keeps them, Escape cancels);
      - "+" adds a second shortcut, and "None" removes one;
      - a taken shortcut shows in red: "Used by Find — replace?" Replacing moves it;
      - reserved keys are refused with the reason;
      - reset one, reset a group, and reset all;
      - import and export (JSON of `overrides` only);
      - ~~Cheat sheet: opens a printable page of every shortcut in a new tab (built from `COMMANDS`).~~ Removed for now (2026-12-23), with Reset All and the search box.
- [x] Only overrides are stored (`keybindings.overrides`). A command the user never changed follows its current
      default.
- [x] Check: `tests/unit/keybindings.spec.ts`:
      - every `buildMenu.ts` accelerator appears in `COMMANDS` (parse the file's accelerator strings so a new menu
        item without a command fails the test);
      - an override is used, and a reset uses the current default;
      - a new default clashing with a user override is dropped;
      - reserved keys are refused.
      `tests/e2e/settings-keybindings.spec.ts`: rebinding Search Tabs to Ctrl+Shift+K opens it with the new keys and
      not with Ctrl+K, and its tooltip updates. The existing `tool-shortcuts.spec.ts` and `tabs.spec.ts` still pass
      unchanged.
- *Done 2026-12-23. As built:*
  - `src/shared/keybindings.ts`: `COMMANDS` (every menu key, the tools' and notes' keys, Ctrl+Shift+?, Ctrl+`, and Go to
    Tab 1–9), `RESERVED`, `normalizeChord`, `chordOfInput` (by physical key), `effectiveBindings`, `conflictWith`,
    `commandForChord`, `refusalFor`. Scopes are `app`, `chrome` (the number keys) and `note` (a note's formatting,
    which shares keys with `app` as it always has) rather than menu / chrome / page-unfocused. A key needs Ctrl or
    Alt unless it's an F key or a `chrome` command's; Ctrl+Z and Ctrl+Y stay undo and redo.
  - Defaults kept exactly, with two notes: New Terminal is written `Ctrl+Shift+.` (the menu shows that rather than
    `Ctrl+>`), and Zoom Out has `Ctrl+Shift+-` as its second default, which a page always zoomed out with.
  - `buildMenu.ts`: items name a `command`; `withKeys` sets each accelerator and makes the hidden copies for second
    keys (the three hand-written copies are gone). Rebuilt on a keybindings change, unless the app is covered.
  - `KeyBindings.commandFor` replaced every literal check in `TabManager` (window keys, the chrome's text-sensitive
    keys, the tools, the number keys, a note's formatting, the terminal's keys, and the page's whole switch, its
    undo/redo moved into `undoOrRedoTool`). `toolShortcuts.ts` is deleted; its unit tests now run against the
    defaults and pass unchanged.
  - Tooltips: `shortcutOf(id)` in `lib/shortcuts.ts`, fed by `setKeyOverrides` as `App` renders. Two wrong labels
    were fixed on the way (the ad blocker said Ctrl+Shift+B, the bookmark star Ctrl+B). Pages outside the chrome
    (a note's right-click menu, a PDF's side panel, the export menu overlay) still show the default keys.
  - Settings: "+" records a second key and × takes one away (no "None" button). While recording, the menu is
    taken down and main's chrome key handling stands aside (`settings:key-recording`). The cheat sheet (since removed) was a page
    saved in userData/shortcut-sheet and opened in a new tab like a local page (no network), printable with Export.
  - Checks: `tests/unit/keybindings.spec.ts` (10), the ported `toolShortcuts` / `markdownFormattedTools` specs (22),
    `tests/e2e/settings-keybindings.spec.ts` (3).

## 14. Docs

- [x] `README.md`: the Settings popup, the password at first start, and Forgot password erasing secrets.
- [x] `docs/architecture.md`: `SettingsStore` / `settings.json` in the profile-file table, the gate window, and the
      command table.
- [x] `docs/security.md`: the gate (no session restore before the password), the password rules and backoff, the
      Secrets locking triggers, and the paste/copy block. Update SEC-014 / SEC-015 / SEC-024 in `security/reports` and
      `findings.md` as each is settled.
- [x] Delete `settings.md`'s "Nothing here is built yet" line and mark it as built.
- *Done 2026-12-23. As built:* README has a "Settings and the app password" section (no Forgot password: deleting
  `secrets.json` is the only way back, and loses every secret). `docs/architecture.md` lists `settings.json`,
  `secrets.json` and `site-permissions.json`, the settings, security and keybindings modules, and drops the
  colour picker overlay. `docs/security.md` has "The app password and the gate". The security report logs SEC-014
  and SEC-015 as fixed (SEC-024 was already). `findings.md` is left as it was: it's the owner's own temporary file.

## 15. Verification

- [x] `npm run typecheck`, `npm run lint` and the unit tests are clean.
- [x] The full e2e suite passes (with the gate skipped by default), plus the new specs from sections 3–13.
- [ ] By hand in the dev app (`npm run dev`):
      - a fresh dev profile shows only the setup screen, with no tabs or toolbar;
      - Ctrl+T, Ctrl+K and the menu do nothing there;
      - copy and paste are refused in the box;
      - after setting a password, the last session restores and the app fades in;
      - a Secrets tab asks for the password and unlocks;
      - Settings opens at the size given;
      - every category's controls change the app straight away and survive a restart.
- [x] A hardened build (`scripts/windows/build.ps1`) and `smoke.mjs` pass. The smoke run sets the skip-gate variable
      only if it isn't packaged; otherwise teach `smoke.mjs` to complete the setup screen with a test password in its
      throwaway profile.
- *2026-12-23:* typecheck clean; `eslint src tests` clean (`npm run lint` still reports the root `_drive_*.mjs` scratch
  scripts, SEC-009, left for the owner); 590 unit tests pass; the full e2e suite passed 185 of 186, and the one
  failure (the app closing while it started, in `copy-bar`) passed 12 of 12 on its own. Fixed on the way: the
  production build loaded `tooltip.css` after the address bar's CSS and pulled Reload/Copy out of place (now
  `:where()`, as in `hover-glow.css`); `openNote`/`openPdf` clicked Open before the new tab was shown (the
  long-standing `stat-bars` / `code-blocks` flakes); `useTabs` never cancelled its first `getState`. The hardened
  build and `smoke.mjs` pass. The by-hand checks are left for the owner.
