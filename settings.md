# Settings — brainstorm

A plan for the settings popup that the toolbar's wheel opens. Nothing here is built yet. Everything is an idea to
choose from, not a commitment.

---

## 1. Requirements so far

- The popup is much bigger than the other popups.
- A **category panel on the left**.
- A **content area on the right** with switches, buttons and descriptions. It scrolls when a category has more than
  fits.
- Categories you named: **General**, **Security**, **Color**, **Layout**, **Keybindings**.
- **The Secrets tab always asks for the app password.** If no password is set, the tab asks you to set one first. The
  encryption underneath this is already built (`SecretStore.setPassword` / `unlock` / `lock`, SEC-014).
- **Until a password is set, the app opens on a password setup screen of its own, and nothing else is available.**
  Every time the browser loads without a password, the window shows only this screen: no tabs, toolbar, sidebars or
  shortcuts. It has **one password box** that is used twice: first to enter the new password, then to re-enter it to
  confirm. Once the password is set, the app loads as usual and the screen never shows again. See "Password setup
  screen" under Security.

---

## 2. The popup

### Size and shape

- About **900 × 620 px**, shrinking with the window down to about 90% of its width and height.
- Below roughly 640 px wide, the category panel collapses to icons only.
- Same look as the other popups: blurred page behind, scrim, rounded panel, the `bookmark-popup` header with its title
  and × button.

```
┌──────────────────────────────────────────────────────────────────────┐
│  Settings                                                         ×  │
├──────────────────┬───────────────────────────────────────────────────┤
│ ◇ Search…        │  Security                                         │
│                  │  Protects your secrets and the app.               │
│ ◇ General        │ ───────────────────────────────────────────────── │
│ ◇ Security    ◀  │  App password                                     │
│ ◇ Privacy        │  Required to open Secrets.          [ Change… ]   │
│ ◇ Color          │                                                   │
│ ◇ Layout         │  Lock after inactivity                            │
│ ◇ Keybindings    │  Secrets lock again after this long. [ 15 min ▾ ] │
│ …                │                                                   │
│                  │  Lock when Windows locks                 [  ●  ]  │
│                  │            (this area scrolls)                    │
├──────────────────┴───────────────────────────────────────────────────┤
│  Reset this category                                                  │
└──────────────────────────────────────────────────────────────────────┘
```

### Icons

- **No emojis anywhere in Settings or the password screens.** Every icon is drawn in the app's own style, like the
  toolbar's: an SVG component in `src/renderer/components/icons` (as `SettingsIcon` is), drawn in `currentColor` so it
  follows the theme, the hover glow and the dimmed state.
- In the sketches in this file, `◇` marks where such an icon goes.
- New icons needed: search, General, Security (padlock), Privacy (shield), Color, Layout, Keybindings, show password
  (eye and eye-crossed), and the → submit arrow in a circle.

### Category panel (left, about 200 px)

- An icon and a name for each category. The selected one is highlighted with the accent colour, like the active tab.
- A **search box** at the top that filters settings across all categories:
  - typing "zoom" shows every matching setting, each labelled with its category;
  - Enter jumps to the first match.
- Remembers the last category opened.
- Keyboard: Up and Down move between categories, Tab moves into the content area.

### Content area (right, scrolls)

- At the top, the category's title and a one-line description.
- Then **sections** with small headings ("Password", "Locking", "Autofill"), so a long category stays easy to scan.
- **Every setting is one row**: a label and a one- or two-line description on the left, and the control on the right.
- Only the content area scrolls. The header and the category panel stay put.
- A changed setting shows a small "reset" icon next to it that sets it back to its default.

### Control kinds (one shared component each, so every category looks the same)

| Control          | Used for                                          |
| ---------------- | ------------------------------------------------- |
| Switch           | On/off settings                                   |
| Segmented choice | 2–4 options side by side (Light / Dark / System)  |
| Dropdown         | Longer option lists                               |
| Slider + number  | Sizes, durations, percentages                     |
| Colour swatch    | Opens the existing colour picker                  |
| Key recorder     | Captures a shortcut (Keybindings)                 |
| Button           | One-off actions (Change password…, Clear data…)   |
| Danger button    | Red; confirmed by typing DELETE, like the other deletion popups |
| Text / path box  | Home page, folders                                |

### Saving

- **Changes apply and save immediately**, with no Save button, like the theme and accent today.
- Only actions that can't be undone confirm first: password changes, clearing data, resetting everything.

---

## 3. Where settings are kept

- **One `SettingsStore` in the main process**, saved as `settings.json` in the profile, like the other stores.
  - Its shape is checked with zod, it has a version number, and every setting has a default.
  - A file it can't read falls back to the defaults, as the other stores do.
- **IPC**: `settings:get`, `settings:set(key, value)` (validated in main), and a `settings:changed` broadcast, so every
  window and overlay updates at once.
- **Renderer**: a `useSetting('layout.sidebarWidth')` hook that returns the value and a setter.
- **Moving over what exists now**: the theme and accent colour live in the renderer's `localStorage` today, and the
  search engine in `SearchSettingsStore`. Move them into the new store on its first run.
- **Kept out of settings.json**: the password, secrets and the Brave key stay in their own encrypted stores.
  settings.json would only hold harmless settings such as "lock after 15 minutes".
- **Import / export** of settings as a JSON file (General → Advanced). Secrets are never included.

---

## 4. Categories

### General

- **Home page:** the built-in home, or an address of your choice.
- **New tab opens:** home, blank, or the address bar ready to type.
- **Search:** Portalogia results (Brave) or Google; shows the remaining Brave quota. The Google toggle in the toolbar
  stays as the quick switch.
- **Search suggestions** in the address bar: on or off, and how many.
- **Downloads:** folder, ask where to save each file, open the folder when a download finishes.
- **Spellcheck** in text boxes and notes: on or off, and which language.
- **About Portalogia:**
  - version, Electron version, and when it was built and signed (from `build-info.json`);
  - a reminder that updates come from `npm run update:win`;
  - licences (`THIRD_PARTY_NOTICES.txt`).
- **Reset all settings** (danger button). Doesn't touch secrets, bookmarks or history. The user must type in RESET similar to other popups.

### Security

**App password**

- **Set password** when none exists, or **Change password**, which asks for the current one first. Change password
  uses the same single box in three steps: *Enter Password* (the current one), then *New Password*, then *Retype
  Password*.
- **Rules for a new password:**
  - a minimum length: 8 characters;
  - a maximum length: 30 characters;
  - no spaces; any other character is allowed (letters of any language, numbers, symbols);
  - type it in twice for it to register
- **Recovery:** not planned. There is no recovery by email or phone; a forgotten password is handled by the reset
  under "Forgotten password" below, which erases the secrets.
- **MFA:** not being built yet. If it is added later, it would send a code to an email address or phone number.

**The password box (one component, used everywhere a password is typed)**

- **No title or label above the box.** The box says what it wants with an italic placeholder, which changes with the
  step:

  | Placeholder         | When it shows                                                           |
  | ------------------- | ----------------------------------------------------------------------- |
  | *Enter Password*    | Typing the existing password: Secrets unlock, app login, the first step of Change password |
  | *Set Password*      | The first entry on the password setup screen                            |
  | *New Password*      | The new password in Change password                                     |
  | *Retype Password*   | The confirming step, in both setup and Change password                  |

  The screen reader label matches the placeholder, so the box is still named without a visible title.
- **Submit arrow:** the → button at the box's right end is an arrow inside a circle. It is dimmed and can't be
  pressed until what's typed can be sent; in the *Set Password* and *New Password* boxes, that means a valid password
  (8–30 characters, no spaces). There is no separate ✓ / × circle.
  - While it's dimmed there, its tooltip says which rule is missed ("At least 8 characters", "No spaces"), since the
    rules aren't listed under the box.
- **Spaces:** the *Set Password* and *New Password* boxes drop a space (or any white space) as it's typed. The
  *Enter Password* and *Retype Password* boxes take spaces, so they give away nothing of the rules to someone trying
  passwords.
- **Logo:** on the password screen, the Portalogia star (the logo without its circle) sits between the name and the box.
- **Character count:** in the *Set Password* and *New Password* boxes, a count such as 6/30 sits left of the eye. The
  count and the eye show only while the pointer is over the box or the cursor is in it.
- **No copying or pasting:**
  - copy, cut and paste are blocked in every password box: Ctrl+C/X/V, Shift+Insert, Ctrl+Insert and Shift+Delete do
    nothing there;
  - the right-click menu is off in the box, and dragging text into or out of it is refused;
  - the box sets `autocomplete="off"` and turns spellcheck off, so neither Windows nor Chromium keeps or suggests
    what's typed;
  - this is done in the box itself (its `copy`, `cut`, `paste`, `drop`, `dragstart` and `contextmenu` events), and the
    setup page's preload offers no clipboard call, so nothing can work around it.
- **Show password:** an eye icon button inside the box, on the right, shows what's typed with one click and hides it
  again with the next; each new step starts hidden. Showing it doesn't allow copying.
- The → submit button sits inside the box at the far right.

**Password setup screen (shown at start while no password is set)**

- **When it shows:** every time the app starts with no password set, before anything else. The window shows only this
  screen:
  - no tab bar, toolbar, sidebars, status bar or Settings wheel;
  - no keyboard shortcuts and no app menu commands;
  - no tabs loaded: the last session is only restored once the password is set, so no site is contacted before then;
  - only the window's own buttons (minimise, close) and the moving background behind it.
- **One password box, used twice** (it works as "The password box" below describes):

  ```
     Step 1                                  Step 2
    ┌─────────────────────────────┐         ┌─────────────────────────────┐
    │ Set Password       6/30 ◇ (→)│         │ Retype Password         ◇ (→)│
    └─────────────────────────────┘         └─────────────────────────────┘
  ```

  1. **Enter the new password:**
     - the box is empty and focused, with the italic placeholder *Set Password*;
     - the box takes no more than 30 characters;
     - Enter, or the → button, moves on only when the password is valid (8–30 characters, no spaces).
  2. **Re-enter it to confirm:**
     - the same box clears and its placeholder changes to *Retype Password*; the change fades, like the other
       transitions in the app;
     - until what's retyped matches the first entry exactly, a ← button stands in place of →; clicking it goes back
       to step 1 with the box empty. Once they match, → returns, and Enter or → sets the password;
       - **Enter while they don't match:** the box shakes, clears, and goes back to step 1 with "The passwords didn't match. Start
         again." The first entry is forgotten, not kept.
- **Once it's set:**
  - any existing secrets are sealed with it at once (`setPassword`), and stay unlocked for this session;
  - the screen fades out and the normal app fades in: the last session is restored, and every button and shortcut
    becomes available;
  - from then on, it never shows again unless the password is removed or reset.
- **Forgotten password:**
  - a Secrets tab's *Enter Password* box has a **Forgot password?** link under it. The password screen (app login
    and the lock screen) has none;
  - it opens a danger popup like the other deletion popups: it says that resetting erases **every secret**, because
    they can't be opened without the password, and the user must type DELETE to confirm;
  - confirming erases the sealed secrets file, removes the password, and the app goes back to the password setup
    screen. Bookmarks, history, settings and everything else are kept.
- **Where it's built:**
  - **its own page** (`setup.html`), loaded by the main process in place of the app's page (`index.html`) when
    `SecretStore.hasPassword()` is false at start;
  - its preload exposes one call, setting the password, and nothing else of the app's API, so the setup page can't
    reach tabs, files or settings;
  - the main process checks the rules again rather than trusting the page, holds back session restore and the menu's
    shortcuts until it succeeds, then loads `index.html`;
  - the password is only held in the page while it's being typed. The first entry is kept in memory until it's
    compared, then cleared; neither is ever written to disk. Only the sealed secrets file is.

**Secrets tab (fixed by your requirement)**

- With the setup screen in front of everything, a Secrets tab can never be opened with no password set.
- Opening it **while locked** shows an unlock screen in the tab: password, Enter, wrong guesses slowed down.
- **When it locks again** (`lock()`), each an option:
  - after N minutes without use (5 / 15 / 30 / 60 / never);
  - when Windows locks or the computer sleeps;
  - when the last Secrets tab closes;
  - when the app closes (always).
- **Lock now** button.
- **Toolbar lock:** a lock button just left of the settings wheel, tooltip "Lock (Ctrl+Alt+L)", and the same
  shortcut from the menu. It locks the secrets and covers every window with the *Enter Password* screen (the
  lock screen) until the password is given.

**App login (optional, off by default)**

- **Ask for the password when the app starts**, before any window shows content. A toggle in Security turns this on.
  - The start screen works like the password setup screen: the whole window shows only one *Enter Password* box (no
    **Forgot password?** link), and no tabs, toolbar, shortcuts or menu commands are available until it's
    unlocked.
  - The last session is restored only after unlocking, so no site is contacted before then.
- **Lock the app after N minutes idle:** the windows blur and an unlock screen covers them. Tabs keep running underneath.
- This password and the Secrets password are the same one. Unlocking the app also unlocks the secrets.


**Autofill**

- New tabs start with autofill on or off (the per-tab tool already exists).
- Fill only on click or Tab (as now), or as soon as the page loads (not recommended).
- While the secrets are locked, autofill does nothing. Optionally, a small "Unlock to fill" prompt.

**Other protections**

- **Code blocks in notes:** reset every "allow this block to run" approval, or turn running code off entirely.
- **Copied secrets:** clear the clipboard after N seconds, and keep them out of Windows clipboard history (as now).
- **Plain-`http:` pages:** how they're marked in the address bar (an icon, "Not secure", or the address in full). This
  decides SEC-015.

### Privacy (new)

- **Ad blocker:**
  - on or off for the whole app (the toolbar's per-site toggle stays);
  - the allowlist: sites where blocking is off, with remove buttons;
  - the filter lists: when they were last refreshed and the commit they're pinned to, a **Refresh now** button, and an
    option to turn off run-time refreshes.
- **Tracking:**
  - send Do Not Track and Global Privacy Control;
  - strip tracking parameters from addresses.
- **Location and weather (SEC-024):** off until you turn them on, a city typed by hand instead of IP location, and
  °C or °F. Multiple cities can be selected. The rotation time and order or if there is a rotation between the temprature units can also be configured.
- **Clear browsing data:** history, cookies and site data, cache, recent searches; for the last hour, day, week or all
  time.
- **Cookies:** block third-party cookies; sites whose cookies are kept, and sites whose cookies are cleared on close.
- **Site permissions:** a list of what each site was allowed (full screen, clipboard), with revoke buttons.

### Color

The **master view for every colour in the app**. The app already uses about 85 colour variables in
`styles/tokens/colors.css`, so this view edits those variables rather than adding new colours.

The user will be able to create "themes" here

Each theme will have the user select a primary color and a light/dark background color.
The light background color should require a minimum lightness, and teh dark background color should only have a maximum lightness that is not very high

- **Lightness limits:** a light background must have a lightness of at least **85%**, and a dark background at most
  **20%**, measured as the colour picker shows it. The picker won't let a background go past its limit.

- **Themes as tiles:** the top of the Color category is a grid of tiles, one per theme, plus a **New theme** tile.
  - Each tile is a small preview: the background colour with a strip of the primary colour, a mock tab and toolbar
    in miniature, and the theme's name underneath.
  - **Clicking a tile selects it for editing:** it gets the accent highlight, and the editor below the grid shows
    that theme's primary colour, light background and dark background, each a colour swatch that opens the existing
    colour picker.
  - The theme in use has its own marker on its tile, and the editor has a **Use this theme** button, so you can edit
    one theme while another stays in use. Clicking a tile never switches the theme by itself.
  - A tile's menu offers rename, duplicate and delete (delete confirmed by typing DELETE). The built-in theme can be
    duplicated but not deleted.
- **The toolbar after this:** once themes are set up in Settings, the toolbar's **primary (accent) colour** control is
  removed; the primary colour is then changed only here. The toolbar's **light/dark toggle button stays**: it switches
  the theme in use between its light and dark background (and the D shortcut still does the same).

- **Live preview:** a colour changes everywhere as you drag. A small sample of the toolbar and tabs sits at the top of
  the content area so the result is visible without closing.

- **Reset:** a reset per colour, per group, or everything.
- **Backgrounds:** the moving metal and fluid backgrounds — on or off, speed, and colour tint.

### Layout

- **Sidebars:**
  - a button to switch the sides of the sidebars: one button swaps them, so whatever is on the left moves to the right
    and whatever is on the right moves to the left
- **Tabs:**
  - a maximum number of tabs open per workspace, replacing today's fixed limit (`MAX_TABS_PER_WORKSPACE`, 7). It
    works as the limit does now: at the limit, no more tabs open, and every way of opening one (the "+" button,
    duplicate, moving a tab in) is disabled. Lowering the limit below the number already open closes nothing: the
    extra tabs stay until they are closed, and no new ones open until the count is under the limit.
  - new tabs open next to the current tab or at the end.
- **Toolbar:**
  - show or hide each button (Google, split, duplicate, move, search tabs, find, zoom), and drag them
    into another order;
  - show the bookmarks bar: always, never, or only on the home page.
- **Status bar:**
  - which items show (clock, Wi-Fi, Bluetooth, battery, weather, page stats);
  - 12- or 24-hour clock, and showing seconds.

### Keybindings

There are about 63 menu shortcuts (`src/main/menu/buildMenu.ts`) plus the tools' shortcuts in the renderer.

- **A grouped, searchable list:**
  - groups such as File, Tabs, Workspaces, Navigation, View, Tools, Zoom, Window, Notes and PDF;
  - each row shows the command's name, its shortcut as a key cap, and a reset icon if it has been changed;
  - search by name or by key ("Ctrl+K" shows what uses it).
- **Changing a shortcut:**
  - click its key cap, press the new keys, then Enter to keep them or Escape to cancel;
  - a command can have **two shortcuts** (some already do, such as Zoom In);
  - a "none" option turns a shortcut off.
- **Conflicts:**
  - a shortcut already taken is shown in red, with "Used by Find — replace?";
  - shortcuts Windows or a text box keeps for itself (Ctrl+C/V/X/Z/A, Alt+F4) can't be assigned;
  - Ctrl+Left/Right inside a text box keeps moving the cursor, as now.
- **Defaults are the shortcuts the app has now.** The first version of the commands table copies every current
  shortcut exactly (the menu's accelerators in `buildMenu.ts` and the renderer's own key handlers), so nothing changes
  for anyone until they change a shortcut themselves.
- **The defaults may change in later versions.** So that a new default reaches people:
  - `settings.json` stores only the shortcuts the user changed, never the whole list. A command that was never changed
    always uses the current default, so a new default takes effect on the next update;
  - a shortcut the user changed keeps their choice, even if its default changes later;
  - if a new default uses keys the user has already given to another command, the user's choice wins and the new
    default is left unassigned. The command shows "No shortcut (its default is in use)" until they pick one;
  - **Reset** always goes back to the defaults of the version installed, not the ones from when the shortcut was
    changed.
- **Reset** one, a group, or all; **import or export** as JSON.
- **Cheat sheet:** a printable view of every shortcut.
- **What it takes to build:**
  - one table of commands: id, name, group, default keys;
  - the menu builds its accelerators from that table, and so do the renderer's key handlers and the tooltips
    (`formatShortcut`);
  - a change rebuilds the menu, so tooltips show the new keys straight away.

---

## 6. Questions for you

1. Should **app login** (a password when the app starts) be offered at all, or only the Secrets lock? Once a password
   is set, should the app ask for it at each start, on a screen like the setup screen, or open straight away? -> There will be a toggle setting for this 
2. ~~Recovery by email or phone: which service, or should recovery wait?~~ Decided: recovery is not planned, and MFA
   is not being built yet. The notes below are kept for reference. 
   - **Email can be sent for free at small volumes**, through a sending service's free plan. Resend offers 3,000 a
     month (100 a day) and Brevo 300 a day. SendGrid no longer has a free plan, and Mailgun's free emails run out
     after 30 days. Check each service's pricing page before choosing.
   - The service's key can't be placed inside the app, where anyone could pull it out and send mail as you. It has to
     sit on a small server that the app asks to send a code. A free serverless plan such as Cloudflare Workers can
     host that, with a limit on how many codes it sends.
   - Sending to any address needs a domain you own, verified with the service.
   - Text messages to a phone are not free with any of these services: each one costs money.
3. ~~Should the toolbar's existing quick controls (theme, accent, Google) stay?~~ Decided: the primary colour control
   leaves the toolbar once themes are in Settings (see Color). The light/dark toggle and the Google toggle stay.
4. ~~**Privacy** separate from **Security**, or one combined category?~~ Decided: Privacy stays its own category.
