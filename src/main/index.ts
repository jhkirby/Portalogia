// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-21

import { rm } from 'node:fs/promises';
import { existsSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import {
  app,
  BrowserWindow,
  clipboard as electronClipboard,
  ipcMain,
  Menu,
  nativeTheme,
  net,
  powerMonitor,
  protocol,
  safeStorage,
  session,
  webContents,
} from 'electron';
import { pathToFileURL } from 'node:url';
import { APP_PAGE_SCHEME, LOCAL_PAGE_SCHEME, MAX_WORKSPACES, PORTALOGIA_SCHEME } from '@shared/constants';
import { isAppPageAddress, serveAppPage } from './protocol/appPageFiles';
import { isLocalPageUrl } from '@shared/url';
import { isNetworkShareUrl } from './net/networkShare';
import { IpcChannel } from '@shared/ipc-contract';
import { AdBlocker } from './adblock/AdBlocker';
import { AdBlockStore } from './adblock/AdBlockStore';
import { BookmarkStore } from './browser/BookmarkStore';
import { BookmarksController } from './browser/BookmarksController';
import { CommentController } from './browser/CommentController';
import { CommentStore } from './browser/CommentStore';
import { HighlighterController } from './browser/HighlighterController';
import { HighlightStore } from './browser/HighlightStore';
import { PenController } from './browser/PenController';
import { TextBoxController } from './browser/TextBoxController';
import { ElementEditStore } from './browser/ElementEditStore';
import { ElementEditController } from './browser/ElementEditController';
import { HistoryController } from './browser/HistoryController';
import { HistoryStore } from './browser/HistoryStore';
import { TextBoxStore } from './browser/TextBoxStore';
import { trackEditableFocus } from './browser/editableFocus';
import { WorkspaceImageStore } from './browser/WorkspaceImageStore';
import { markdownAnnotationStore } from './browser/MarkdownAnnotationStore';
import { pdfAnnotationStore } from './browser/PdfAnnotationStore';
import { PenStore } from './browser/PenStore';
import { SecretsController } from './browser/SecretsController';
import { SecretStore } from './browser/SecretStore';
import { SessionStore } from './browser/SessionStore';
import { SharedTabRegistry } from './browser/SharedTabRegistry';
import { SiteRequestLog } from './browser/SiteRequestLog';
import { SiteTraceService } from './browser/SiteTraceService';
import { forgetTrustedCodeBlocks, TabManager } from './browser/TabManager';
import { KeyBindings } from './browser/KeyBindings';
import { applySpellcheck, followDownloadSettings, registerGeneralSettingsIpc } from './settings/GeneralSettings';
import { registerKeybindingsSettingsIpc } from './settings/KeybindingsSettings';
import { z } from 'zod';
import type { PasswordResult } from '@shared/passwordRules';
import { CopyNotifier } from './browser/CopyNotifier';
import { registerAdBlockIpc } from './ipc/registerAdBlockIpc';
import { registerAccentColorIpc } from './ipc/registerAccentColorIpc';
import { registerMarkdownIpc } from './ipc/registerMarkdownIpc';
import { registerSearchIpc } from './ipc/registerSearchIpc';
import { registerSettingsIpc } from './ipc/registerSettingsIpc';
import { SettingsStore } from './settings/SettingsStore';
import { registerTabIpc } from './ipc/registerTabIpc';
import { registerThemeIpc } from './ipc/registerThemeIpc';
import { requestFinished, requestStarted, responseStarted } from './browser/loadProgress';
import { registerStatusIpc } from './ipc/registerStatusIpc';
import { registerPrivacySettingsIpc } from './settings/PrivacySettings';
import { sitePermissionRule } from './settings/privacyRules';
import { SitePermissionStore } from './settings/SitePermissionStore';
import { registerWindowIpc } from './ipc/registerWindowIpc';
import { chromeWindowOf } from './ipc/senderGuards';
import { buildMenu, OPEN_NEW_WINDOW_MENU_ID } from './menu/buildMenu';
import { GeoLookup } from './net/GeoLookup';
import { replayTraceFile, spawnTracert, TraceRunner } from './net/TraceRunner';
import { buildHomePageHtml, homeBackgroundCss, pageBackgrounds } from './protocol/homePage';
import { serveSearchPage } from './protocol/searchPage';
import { BraveSearchProvider } from './search/BraveSearchProvider';
import { fixtureFetch } from './search/fixtureFetch';
import { SearchKeyStore } from './search/SearchKeyStore';
import { SearchQuotaStore } from './search/SearchQuotaStore';
import { SearchService } from './search/SearchService';
import { RecentSearchStore } from './search/RecentSearchStore';
import { SearchSettingsStore } from './search/SearchSettingsStore';
import { TerminalManager } from './terminal/TerminalManager';
import { createMainWindow } from './windows/MainWindow';
import { GateService, openGateWindow } from './windows/GateWindow';
import { PasswordService } from './security/PasswordService';
import { AppCovers } from './security/AppCovers';
import { SecretsLocker } from './security/SecretsLocker';
import { AppLocker } from './security/AppLocker';
import { watchTitlebarHover } from './windows/titlebarHover';
import { rendererDevServerUrl } from './platform/devServer';

// Electron requires this to be set before `app.whenReady()`.
app.setName('Portalogia');

// Dev runs get their own profile so they never open the installed app's
// data — bookmarks, history, cookies, and above all saved secrets. It also
// gives dev its own `Local State` key, so the installed app's encrypted
// secrets can't be decrypted even if they were copied over. An explicit
// `--user-data-dir` (the e2e fixtures pass a temp dir) still wins. This has
// to run before anything reads `userData`, which the stores below do as
// soon as this module loads.
if (!app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', join(app.getPath('appData'), 'Portalogia-Dev'));
}

// The app was called Northstar before, so a profile may still sit under the
// old folder name. Move it over once, the first time the renamed app starts,
// so bookmarks, history, sessions and secrets (whose key lives in the
// profile's `Local State`) carry across. A profile already under the new
// name is never touched, and an explicit `--user-data-dir` is left alone.
if (!app.commandLine.hasSwitch('user-data-dir')) {
  const legacyName = app.isPackaged ? 'Northstar' : 'Northstar-Dev';
  const legacyDir = join(app.getPath('appData'), legacyName);
  const userDataDir = app.getPath('userData');
  if (existsSync(legacyDir) && !existsSync(userDataDir)) {
    try {
      renameSync(legacyDir, userDataDir);
    } catch (error) {
      console.error(`Could not move the old ${legacyName} profile to ${userDataDir}:`, error);
    }
  }
}

// Custom schemes must be registered as privileged before the app is ready.
// `standard: true` gives it normal URL parsing (host, path); `secure: true`
// treats it like https for mixed-content purposes; script isn't needed
// since the home page is pure server-rendered markup, so fetch/CORS stay off.
protocol.registerSchemesAsPrivileged([
  {
    scheme: PORTALOGIA_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: false, corsEnabled: false },
  },
  // A page opened from the computer (SEC-003): its scripts may fetch their own folder's files, as a `file:` page's
  // did, but only those — each opened page is an origin of its own, and CORS stays off, so nothing else can read them.
  {
    scheme: LOCAL_PAGE_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: false, stream: true },
  },
  // The app's own pages in a built app (SEC-006: the packaged build's `file:` pages lose the rights their module
  // scripts need). CORS on so module scripts and workers load; no other origin is sent an allow header, so none can
  // read these pages.
  {
    scheme: APP_PAGE_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, codeCache: true },
  },
]);

/** What a page opened from the computer shows once its address means nothing: after a restart, or a missing file. */
const LOCAL_PAGE_GONE_HTML = `<!doctype html><meta charset="utf-8"><title>Page not available</title>
<body style="font: 14px system-ui, sans-serif; margin: 3em; color: #888">
<p>This page was opened from the computer, and isn’t available at this address any more.</p>
<p>Open it again with <b>File › Open File</b>.</p></body>`;

// Tracks whichever window is currently frontmost, so the application menu
// (accelerators like Ctrl+T act on whichever window is actually focused,
// the correct behavior for a native app menu — unlike `registerTabIpc`'s
// channels, see its own doc comment for why those resolve per-request
// instead) always acts on the right window.
let activeTabManager: TabManager | null = null;

// Every open window's own `TabManager`, keyed by `BrowserWindow.id` —
// resolves a *specific* window regardless of focus, which `registerTabIpc`
// and `openNewWindow` need: a request's sending window
// (`BrowserWindow.fromWebContents(event.sender)`) isn't necessarily
// whichever window last had OS focus (clicking into a background window is
// ordinary, not a focus-stealing gesture).
const tabManagersByWindowId = new Map<number, TabManager>();
/** Each command's keys for the menu (Settings → Keybindings); made with the first menu, once the settings are read. */
let menuKeys: KeyBindings | undefined;

// Everything main does as the app quits, under one `before-quit` listener rather than one each: a dozen of them
// tripped Node's possible-leak warning. Run in the order they were added.
const quitTasks: Array<(event: Electron.Event) => void> = [];
function onBeforeQuit(task: (event: Electron.Event) => void): void {
  quitTasks.push(task);
}
app.on('before-quit', (event) => {
  for (const task of quitTasks) {
    task(event);
  }
});

// The Settings popup's settings (`settings.json`), one set for every window.
const settingsStore = new SettingsStore(join(app.getPath('userData'), 'settings.json'));
onBeforeQuit(() => settingsStore.flush());
// Light or dark from the start (dark by default), not Windows' choice: the password screen and every page drawn
// before the chrome has loaded (which sets it from then on, `setNativeTheme`) follow it.
nativeTheme.themeSource = settingsStore.get().color.mode;

// Bookmarks aren't scoped to a window — one store, shared by every
// `TabManager` and by the `portalogia://home` page each of them can show.
const bookmarkStore = new BookmarkStore(join(app.getPath('userData'), 'bookmarks.json'));

// Same reasoning as `bookmarkStore` — not scoped to a window. In the
// ordinary case there's only ever one window open anyway; the `activate`
// relaunch path below (macOS's "reopen from the dock") is the same
// situation a plain restart is, just without the process itself exiting
// first.
// Saved workspace images, shared by every window like `bookmarkStore`.
const workspaceImageStore = new WorkspaceImageStore(join(app.getPath('userData'), 'workspace-images.json'));
const sessionStore = new SessionStore(join(app.getPath('userData'), 'session.json'));

// The tabs, workspaces, and their native views — one set, shared by every
// window's `TabManager` rather than each owning its own independent copy.
// See its own class doc comment for why: without this, every window got
// its own separate "Home" workspace, a new workspace created in one window
// never showed up in another's sidebar, and a tab created in one window
// was invisible — and unreachable — from any other.
const sharedRegistry = new SharedTabRegistry();

// Web-tab highlights aren't scoped to a window either — same reasoning as
// `bookmarkStore`, and shared with every `TabManager` the same way
// `sharedRegistry` is, since a tab (and its highlights) can move between
// windows. See `HighlighterController`'s own class doc comment.
const highlightStore = new HighlightStore(join(app.getPath('userData'), 'highlights.json'));
const highlighterController = new HighlighterController(sharedRegistry, highlightStore);

// Dropped comments aren't scoped to a window either — same reasoning as
// `highlightStore`/`highlighterController` just above.
const commentStore = new CommentStore(join(app.getPath('userData'), 'comments.json'));
const commentController = new CommentController(sharedRegistry, commentStore);

// Text boxes aren't scoped to a window either — same reasoning as `commentStore`/
// `commentController` just above.
const textBoxStore = new TextBoxStore(join(app.getPath('userData'), 'text-boxes.json'));
const textBoxController = new TextBoxController(sharedRegistry, textBoxStore);
onBeforeQuit(() => textBoxController.flush());
// A secret copied in the last moments before quitting mustn't outlive the app on the clipboard. Reading the clipboard
// to check it's still there takes a moment, so the quit waits for it (half a second at most), then goes on.
let copiedSecretChecked = false;
onBeforeQuit((event) => {
  if (copiedSecretChecked || !secretsController?.hasCopiedSecret) {
    return;
  }
  copiedSecretChecked = true;
  event.preventDefault();
  const giveUp = new Promise<void>((resolve) => setTimeout(resolve, 500));
  void Promise.race([secretsController.clearCopiedSecret().catch(() => undefined), giveUp]).then(() => app.quit());
});
// The Element Selector's edits (hidden elements, styles, text), kept by page address for every window alike.
const elementEditController = new ElementEditController(
  sharedRegistry,
  new ElementEditStore(join(app.getPath('userData'), 'element-edits.json')),
);
onBeforeQuit(() => elementEditController.flush());

// The browsing history isn't scoped to a window either, and a History tab can move between them — same
// reasoning as `commentStore`/`commentController` above. Recording starts once the app is ready (see below).
const historyStore = new HistoryStore(join(app.getPath('userData'), 'history.json'));
const historyController = new HistoryController(sharedRegistry, historyStore, () => bookmarkStore.list());
onBeforeQuit(() => historyController.flush());
// The address bar's recent searches (Search mode's dropdown): only the words typed, cleared with the history.
const recentSearchStore = new RecentSearchStore(join(app.getPath('userData'), 'recent-searches.json'));
onBeforeQuit(() => recentSearchStore.flush());

// Bookmarks Tabs move between windows too: one controller serves them all.
const bookmarksController = new BookmarksController(sharedRegistry, bookmarkStore);

// Site tracing. The location databases ship in the app's resources (`resources/geo` in the repo). Traces are kept in
// memory only, and nothing about them is written: the first-use notice's flag an older build saved is removed. An unpackaged build can replay a recorded trace instead of
// probing (`PORTALOGIA_TEST_TRACE_FIXTURE`, for end-to-end tests), and map every host name to one address
// (`PORTALOGIA_TEST_TRACE_RESOLVE`); a packaged build ignores both.
const siteRequestLog = new SiteRequestLog();
const traceFixture = app.isPackaged ? undefined : process.env['PORTALOGIA_TEST_TRACE_FIXTURE'];
const traceResolveTo = app.isPackaged ? undefined : process.env['PORTALOGIA_TEST_TRACE_RESOLVE'];
const geoLookup = new GeoLookup(
  // Unpackaged, main runs from `out/main` (under the dev server or launched directly), two levels below the repo.
  app.isPackaged ? join(process.resourcesPath, 'geo') : join(__dirname, '../../resources/geo'),
);
const siteTraceService = new SiteTraceService(
  siteRequestLog,
  new TraceRunner({
    spawnTrace: traceFixture ? replayTraceFile(traceFixture) : spawnTracert,
    ...(traceResolveTo ? { resolveHost: async () => [traceResolveTo] } : {}),
    locate: (ip) => geoLookup.lookup(ip),
    supported: process.platform === 'win32' || traceFixture !== undefined,
  }),
  geoLookup,
);
void rm(join(app.getPath('userData'), 'trace-consent.json'), { force: true }).catch(() => undefined);

// Secrets, likewise one for every window — but made once the app is ready, since `safeStorage` (which keeps the file
// encrypted, on Windows with the user's own DPAPI key) can't encrypt before then.
let secretStore: SecretStore | null = null;
function getSecretStore(): SecretStore {
  secretStore ??= new SecretStore(join(app.getPath('userData'), 'secrets.json'), {
    isAvailable: () => safeStorage.isEncryptionAvailable(),
    encrypt: (plainText) => safeStorage.encryptString(plainText),
    decrypt: (data) => safeStorage.decryptString(data),
  });
  return secretStore;
}
let secretsController: SecretsController | null = null;
function getSecretsController(): SecretsController {
  secretsController ??= new SecretsController(sharedRegistry, getSecretStore(), getPasswordService(), {
    clipboardClearMs: () => settingsStore.get().security.clipboardClearSeconds * 1000,
    fillOnLoad: () => settingsStore.get().security.autofillMode === 'load',
    onActivity: () => secretsLocker?.noteActivity(),
  });
  return secretsController;
}

// The app password (settings.md), over the secrets it seals, and the password screen that asks for it.
let passwordService: PasswordService | null = null;
function getPasswordService(): PasswordService {
  passwordService ??= new PasswordService(getSecretStore());
  return passwordService;
}
// Made once the app is ready (they need `powerMonitor` and the windows); until then nothing can be locked or covered.
let secretsLocker: SecretsLocker | null = null;
let appCovers: AppCovers | null = null;
/** Covers the app with the password screen now; a no-op until the covers exist. */
let lockApp: () => void = () => undefined;
let gateService: GateService | null = null;
function getGateService(): GateService {
  gateService ??= new GateService(getPasswordService());
  return gateService;
}

/**
 * Which password screen the app starts behind: the setup screen while no password is set, the login screen when app
 * login is on, or none. End-to-end tests skip it (`PORTALOGIA_TEST_SKIP_PASSWORD_GATE`), except the ones about it; a
 * packaged build ignores the variable.
 */
function gateAtStart(): 'setup' | 'login' | null {
  if (!app.isPackaged && process.env['PORTALOGIA_TEST_SKIP_PASSWORD_GATE'] === '1') {
    return null;
  }
  const { hasPassword } = getPasswordService().state();
  if (!hasPassword) {
    return 'setup';
  }
  return settingsStore.get().security.appLogin ? 'login' : null;
}

// Search results (`portalogia://search`), one service for every window. Made once the app is ready, since its key is
// kept encrypted with `safeStorage`. In an unpackaged build the key may come from the repo's `.env`
// (`BRAVE_SEARCH_API_KEY`), read here when the app runs — never through electron-vite's `import.meta.env`, which would
// copy it into the built bundle — and end-to-end tests answer from hand-written responses instead of the network
// (`PORTALOGIA_TEST_SEARCH_FIXTURE`). A packaged build ignores both.
let searchService: SearchService | null = null;
function getSearchService(): SearchService {
  if (searchService) {
    return searchService;
  }
  const searchFixture = app.isPackaged ? undefined : process.env['PORTALOGIA_TEST_SEARCH_FIXTURE'];
  let envKey: string | null = null;
  // Under test the real key is never even read, so no test can spend a real search.
  if (!app.isPackaged && !searchFixture) {
    try {
      // Unpackaged, main runs from `out/main`, two levels below the repo.
      process.loadEnvFile(join(__dirname, '../../.env'));
    } catch {
      // No `.env` is fine: the results page's Connect form asks for a key instead.
    }
    envKey = process.env['BRAVE_SEARCH_API_KEY'] ?? null;
  }
  const userData = app.getPath('userData');
  searchService = new SearchService(
    new BraveSearchProvider(searchFixture ? fixtureFetch(searchFixture) : (url, init) => net.fetch(url, init)),
    new SearchQuotaStore(join(userData, 'search-quota.json')),
    new SearchKeyStore(
      join(userData, 'search-key.json'),
      {
        isAvailable: () => safeStorage.isEncryptionAvailable(),
        encrypt: (plainText) => safeStorage.encryptString(plainText),
        decrypt: (data) => safeStorage.decryptString(data),
      },
      searchFixture ? 'test-fixture-key' : envKey,
    ),
    new SearchSettingsStore(join(userData, 'search-settings.json')),
  );
  onBeforeQuit(() => searchService?.dispose());
  return searchService;
}

// Pen strokes aren't scoped to a window either — same reasoning as
// `highlightStore`/`highlighterController` just above.
const penStore = new PenStore(join(app.getPath('userData'), 'pen-strokes.json'));
const penController = new PenController(sharedRegistry, penStore);

// Marks drawn on PDFs live here, not in the PDFs — see `PdfAnnotationStore`.
pdfAnnotationStore.init(join(app.getPath('userData'), 'pdf-annotations.json'));
onBeforeQuit(() => pdfAnnotationStore.flush());
// Marks drawn on Markdown notes live here, not in the notes — see `MarkdownAnnotationStore`.
markdownAnnotationStore.init(join(app.getPath('userData'), 'markdown-annotations.json'));
onBeforeQuit(() => markdownAnnotationStore.flush());

// Ad blocking is app-wide too: every tab shares the default session it hooks into.
const adBlockStore = new AdBlockStore(join(app.getPath('userData'), 'adblock.json'));
onBeforeQuit(() => adBlockStore.flush());
const adBlocker = new AdBlocker(
  adBlockStore,
  {
    // Inside app.asar when packaged (copied there by build.ps1); `resources/adblock` in the repository otherwise.
    shippedDir: app.isPackaged ? join(app.getAppPath(), 'adblock') : join(__dirname, '../../resources/adblock'),
    cache: join(app.getPath('userData'), 'adblock', 'engine.bin'),
    legacyCache: join(app.getPath('userData'), 'adblock-engine.bin'),
  },
  (contentsId) => {
    for (const [tabId, view] of sharedRegistry.views) {
      if (!view.webContents.isDestroyed() && view.webContents.id === contentsId) {
        return tabId;
      }
    }
    return undefined;
  },
  () => {
    const state = adBlocker.getState();
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
        window.webContents.send(IpcChannel.AdBlockState, state);
      }
    }
  },
  // Privacy in Settings: Do Not Track, GPC, tracking parameters, list refresh and third-party cookies.
  () => settingsStore.get().privacy,
);
// Privacy → Site permissions: what each site was allowed, and what the user took back.
const sitePermissionStore = new SitePermissionStore(join(app.getPath('userData'), 'site-permissions.json'));
onBeforeQuit(() => sitePermissionStore.flush());

// Every open terminal tab's own pty process — one instance shared the same
// way `sharedRegistry` is, since a terminal tab can now move between
// windows the same as a browser tab can (dragged into another window's tab
// bar, or dragged out to tear off into a new one), and its shell process
// has to stay reachable regardless of which window currently displays it.
const sharedTerminalManager = new TerminalManager(
  // Pushed to the terminal tab's own `WebContentsView`, not any chrome
  // window — each terminal renders in its own page (see
  // `TabManager.createTerminalTab`), so that's the only webContents
  // actually listening for it, and it's reachable through
  // `sharedRegistry.views` regardless of which window currently has that
  // view mounted.
  (id, data) => {
    const contents = sharedRegistry.views.get(id)?.webContents;
    if (contents && !contents.isDestroyed()) {
      contents.send(IpcChannel.TerminalData, { id, data });
    }
  },
  (id) => {
    const state = sharedRegistry.states.get(id);
    if (state?.kind === 'terminal') {
      sharedRegistry.states.set(id, { ...state, exited: true });
    }
    const contents = sharedRegistry.views.get(id)?.webContents;
    if (contents && !contents.isDestroyed()) {
      contents.send(IpcChannel.TerminalExited, { id });
    }
    sharedRegistry.notifyAll();
  },
);

void app.whenReady().then(() => {
  // First, so the headers hook the chrome's CSP registers through exists before any window does.
  void adBlocker.start(session.defaultSession);
  // The load progress estimate counts each page's requests: sent, then completed (through the history's own listener,
  // the session allowing one per event) or failed; and its bytes, by each response's size as it starts.
  historyController.attachTo(
    session.defaultSession,
    (details) => {
      requestFinished(details.webContentsId, details.id);
      siteRequestLog.recordCompleted(details);
    },
    (details) => siteRequestLog.recordRedirect(details),
  );
  session.defaultSession.webRequest.onSendHeaders({ urls: ['http://*/*', 'https://*/*'] }, (details) =>
    requestStarted(details.webContentsId),
  );
  session.defaultSession.webRequest.onResponseStarted({ urls: ['http://*/*', 'https://*/*'] }, (details) =>
    responseStarted(details.webContentsId, details.id, contentLengthOf(details.responseHeaders)),
  );
  session.defaultSession.webRequest.onErrorOccurred({ urls: ['http://*/*', 'https://*/*'] }, (details) =>
    requestFinished(details.webContentsId, details.id, true),
  );

  // Deny every site permission request (camera, mic, geolocation, ...) by
  // default. A future version should replace this with a per-origin
  // prompt; refusing everything is the safe default until that exists.
  // Granted to web pages and the app's own pages only: fullscreen, what a video's fullscreen button asks for; and
  // writing text to the clipboard, what a "Copy" button asks for (`navigator.clipboard.writeText`). The write is
  // sanitized and can't read anything back — reading the clipboard (`clipboard-read`) stays refused, as browsers ask
  // first. The app's pages are asked about since they moved off `file:` to `portalogia-app:` (SEC-006).
  // Each grant is noted for Privacy → Site permissions, and one the user took back there is refused from then on.
  const isGrantedPermission = sitePermissionRule(
    (permission, url) =>
      (/^https?:/i.test(url) || isAppPageAddress(url)) &&
      (permission === 'fullscreen' || permission === 'clipboard-sanitized-write'),
    sitePermissionStore,
  );
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback, details) => {
    callback(isGrantedPermission(permission, details.requestingUrl, true));
  });
  // And the same answer when a page only asks whether it has one (`navigator.permissions.query`, listing cameras and
  // microphones): with no check handler, Electron says yes to everything, which told sites the refused ones were granted.
  session.defaultSession.setPermissionCheckHandler((_webContents, permission, requestingOrigin) =>
    isGrantedPermission(permission, requestingOrigin, false),
  );

  protocol.handle(PORTALOGIA_SCHEME, (request) => {
    const url = new URL(request.url);
    if (url.hostname === 'search') {
      const devServerUrl = app.isPackaged ? null : (rendererDevServerUrl() ?? null);
      return serveSearchPage(
        url,
        {
          devServerUrl,
          rendererDir: join(__dirname, '../renderer'),
          fetchDev: (address, headers) => net.fetch(address, { headers }),
        },
        request.headers,
      );
    }
    if (url.hostname !== 'home') {
      return new Response('Not found', { status: 404 });
    }
    return new Response(buildHomePageHtml(pageBackgrounds(settingsStore.get().color)), {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        // No script runs on this page at all, so this is defense in depth
        // rather than a load-bearing protection — but it's free, and it's
        // the delivery method the rest of the app's chrome CSP also uses.
        'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action https:;",
      },
    });
  });

  // The app's own pages, from the built ones only (`appPages.ts`).
  protocol.handle(APP_PAGE_SCHEME, (request) => serveAppPage(request));

  // A page opened from the computer is served from its own folder only (`LocalPageFolders`), never as `file:`.
  protocol.handle(LOCAL_PAGE_SCHEME, (request) => {
    const path = sharedRegistry.localPages.resolve(request.url);
    if (!path) {
      return new Response(LOCAL_PAGE_GONE_HTML, {
        status: 404,
        headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" },
      });
    }
    return net.fetch(pathToFileURL(path).toString());
  });

  // No page ever requests a file on another computer (SEC-002): Windows would send the user's sign-in to that host.
  // Checked here, for every request of every page, rather than in each place a page could name one (a note's CSS, an
  // SVG, a picture, a link), so none is missed.
  adBlocker.addRequestGuard((details) => isNetworkShareUrl(details.url));

  // Nothing from a page opened from the computer reaches the internet unless its tab's network button allows it
  // (SEC-003): what it read from its folder can't be sent out. The page's own navigations are judged in
  // `TabManager` (`localPageMayOpen`), so the chrome loading another address into the tab is never stopped here.
  adBlocker.addRequestGuard((details) => {
    const contents = details.webContents;
    if (!contents || contents.isDestroyed() || details.resourceType === 'mainFrame' || !isLocalPageUrl(contents.getURL())) {
      return false;
    }
    if (isLocalPageUrl(details.url) || /^(data|blob|about):/i.test(details.url)) {
      return false;
    }
    for (const [tabId, view] of sharedRegistry.views) {
      if (view.webContents === contents) {
        const state = sharedRegistry.states.get(tabId);
        return !(state?.kind === 'browser' && state.localNetwork);
      }
    }
    return true;
  });

  trackEditableFocus();
  getSecretsController();
  secretsLocker = new SecretsLocker({
    lock: () => getPasswordService().lock(),
    settings: () => settingsStore.get().security,
    onOsLock: (listener) => {
      powerMonitor.on('lock-screen', listener);
      powerMonitor.on('suspend', listener);
    },
    now: Date.now,
    setInterval: (callback, ms) => setInterval(callback, ms),
  });
  appCovers = new AppCovers(
    getGateService(),
    () => BrowserWindow.getAllWindows().filter((window) => tabManagersByWindowId.has(window.id)),
    (enabled) => (enabled ? installMenu() : Menu.setApplicationMenu(null)),
  );
  const covers = appCovers;
  // Lock now (the toolbar's lock, the menu's Ctrl+Alt+L) and the idle lock alike. With no password yet (only when the
  // password screen was skipped for tests) there is nothing to give, so the cover asks for one to be set instead.
  lockApp = () => {
    if (covers.covered) {
      return;
    }
    const passwords = getPasswordService();
    if (!passwords.state().hasPassword) {
      covers.cover('setup');
      return;
    }
    passwords.lock();
    covers.cover('lock');
  };
  ipcMain.on(IpcChannel.AppLock, (event) => {
    if (chromeWindowOf(event.sender)) {
      lockApp();
    }
  });
  // Settings → Security. Only a window's own chrome may ask; main checks both passwords again whatever the page did.
  const changePasswordSchema = z.object({ current: z.string().max(256), next: z.string().max(256) });
  ipcMain.handle(IpcChannel.SettingsChangePassword, async (event, raw: unknown): Promise<PasswordResult> => {
    const parsed = changePasswordSchema.safeParse(raw);
    if (!chromeWindowOf(event.sender) || !parsed.success) {
      return { ok: false, message: 'The password could not be changed' };
    }
    return getPasswordService().change(parsed.data.current, parsed.data.next);
  });
  ipcMain.on(IpcChannel.SettingsResetCodeApprovals, (event) => {
    if (chromeWindowOf(event.sender)) {
      forgetTrustedCodeBlocks();
    }
  });
  new AppLocker({
    settings: () => settingsStore.get().security,
    systemIdleSeconds: () => powerMonitor.getSystemIdleTime(),
    covered: () => covers.covered,
    lockApp: () => lockApp(),
    setInterval: (callback, ms) => setInterval(callback, ms),
  });
  // Always locked again as the app closes: the next start asks for the password before any secret is shown.
  onBeforeQuit(() => getPasswordService().lock());
  registerTabIpc(resolveTabManagerForEvent, resolveTabManagerForTab, resolveTabForContents);
  registerSearchIpc(getSearchService(), resolveTabForContents);
  registerMarkdownIpc(resolveTabManagerForEvent, resolveTabManagerForTab);
  registerWindowIpc();
  registerStatusIpc(settingsStore);
  registerThemeIpc();
  registerSettingsIpc(settingsStore);
  registerGeneralSettingsIpc(settingsStore);
  registerKeybindingsSettingsIpc(
    settingsStore,
    // While a key is recorded the menu is down, so none of its accelerators takes the key first.
    (recording) => {
      if (recording) {
        Menu.setApplicationMenu(null);
      } else if (!appCovers?.covered) {
        installMenu();
      }
    },
  );
  registerPrivacySettingsIpc(
    {
      store: settingsStore,
      adBlocker,
      permissions: sitePermissionStore,
      session: session.defaultSession,
      clearHistory: (range) => historyController.clear(range),
      clearSearches: (range) => recentSearchStore.removeSince(HistoryController.cutoffFor(range, Date.now())),
  });
  // General → Downloads and Spellcheck, applied to the session every tab uses, now and at each change.
  followDownloadSettings(session.defaultSession, () => settingsStore.get());
  applySpellcheck(session.defaultSession, settingsStore.get().general);
  // An open home page takes a theme's new backgrounds at once (a new one is built in them); the last inserted rule is
  // taken off first, so a page holds one.
  const homeThemeCss = new WeakMap<Electron.WebContents, string>();
  settingsStore.onChange((settings, changed) => {
    if (changed.includes('color')) {
      const css = homeBackgroundCss(pageBackgrounds(settings.color));
      for (const contents of webContents.getAllWebContents()) {
        if (contents.isDestroyed() || !contents.getURL().startsWith('portalogia://home')) {
          continue;
        }
        const previous = homeThemeCss.get(contents);
        if (previous) {
          void contents.removeInsertedCSS(previous).catch(() => undefined);
        }
        void contents
          .insertCSS(css)
          .then((key) => homeThemeCss.set(contents, key))
          .catch(() => undefined);
      }
    }
    if (changed.includes('general')) {
      applySpellcheck(session.defaultSession, settings.general);
    }
    // Keybindings: the menu shows (and its accelerators take) the new keys. Not while the app is covered, which has
    // no menu at all; uncovering puts it back up with them.
    if (changed.includes('keybindings') && !appCovers?.covered) {
      installMenu();
    }
    // Layout → Sidebars swapped: every window's pages move to the other side of their sidebars.
    if (changed.includes('layout')) {
      for (const manager of tabManagersByWindowId.values()) {
        manager.updateBounds();
      }
    }
  });
  registerAdBlockIpc(adBlocker);
  registerAccentColorIpc(() => {
    highlighterController.broadcastColor((tabId) => sharedRegistry.mountOwners.get(tabId)?.isHighlighterActive() ?? false);
    commentController.broadcastColor((tabId) => sharedRegistry.mountOwners.get(tabId)?.isCommentToolActive() ?? false);
    textBoxController.broadcastColor((tabId) => sharedRegistry.mountOwners.get(tabId)?.isTextToolActive() ?? false);
    penController.broadcastColor((tabId) => sharedRegistry.mountOwners.get(tabId)?.isPenActive() ?? false);
    for (const manager of new Set(sharedRegistry.mountOwners.values())) {
      manager.refreshElementSelectorColor();
    }
  });
  registerOpenNewWindowIpc();
  startCopyNotifier();
  void startApp();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      launchWindow();
    }
  });
});

/** How long after the password is set or given the app's window shows even if it never said it had painted. */
const GATE_REVEAL_FALLBACK_MS = 5000;

/**
 * Opens the app: behind the password screen first, when one is needed (`gateAtStart`). Until it's done there is no
 * menu (so no shortcut does anything), no window of the app's, and no session restored, so no site is contacted. Then
 * the app's window opens where the screen was, and the screen fades away over it.
 */
async function startApp(): Promise<void> {
  const gate = gateAtStart();
  const opened = gate ? await openGateWindow(getGateService(), gate, adBlocker) : null;
  installMenu();
  const window = launchWindow();
  if (opened) {
    window.setBounds(opened.bounds);
    if (opened.maximized) {
      window.maximize();
    }
    // Normally the app's window has painted by now and simply shows. Should its first load be cut short (the dev
    // server reloading every page once it finds a new dependency), the screen still goes and the window still shows.
    let revealed = false;
    const reveal = (): void => {
      if (revealed || window.isDestroyed()) {
        return;
      }
      revealed = true;
      if (!window.isVisible()) {
        window.show();
      }
      opened.close();
    };
    window.once('ready-to-show', reveal);
    setTimeout(reveal, GATE_REVEAL_FALLBACK_MS);
  }
}

/** Puts up the application menu, and with it every shortcut (taken away while the app is covered, `AppCovers`). */
function installMenu(): void {
  const keys = (menuKeys ??= new KeyBindings(() => settingsStore.get().keybindings.overrides));
  buildMenu(
    () => activeTabManager,
    () => activeTabManager?.getState().activeTabId ?? null,
    // A new workspace (and its fresh home tab) rather than the restored
    // session `launchWindow`'s default `onReady` gives the ordinary
    // launch path — this window is meant to start empty, not replay
    // whatever was already open elsewhere.
    openWindowWithNewWorkspace,
    () => openNewWindow(activeTabManager),
    adBlocker,
    () => lockApp(),
    (id) => keys.bindings().keys.get(id) ?? [],
  );
  syncOpenNewWindowMenu();
}

app.on('window-all-closed', () => {
  // Every terminal's shell process is shared app-wide now (`sharedTerminalManager`),
  // not owned by any one window — killed here, once, rather than by
  // whichever window happens to close (which might not even be the last
  // one, and might not be the window that originally spawned a given
  // shell).
  sharedTerminalManager.disposeAll();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

/**
 * A response's size from its headers, for the load's byte count.
 * @param headers The response's headers, any case.
 * @returns Its `Content-Length` in bytes, or `null` if it gave none (or nonsense).
 */
function contentLengthOf(headers: Record<string, string[]> | undefined): number | null {
  const entry = Object.entries(headers ?? {}).find(([name]) => name.toLowerCase() === 'content-length');
  const value = entry ? Number(entry[1][0]) : Number.NaN;
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * Resolves the `TabManager` owning whichever window actually sent a
 * request — see `registerTabIpc`'s own doc comment for why this has to be
 * `event.sender`-based rather than "whichever window is focused" (the old
 * behavior, back when only one window could ever exist). Only a window's
 * own chrome page resolves (`chromeWindowOf`); a tab's page is refused, so
 * it can't reach the chrome's channels. Throws rather than returning
 * `undefined` so every `registerTabIpc` handler's own try/catch turns this
 * into an ordinary `IpcResult` failure the same way it already handles any
 * other main-process error.
 * @param event An IPC event carrying the sending `webContents`.
 */
function resolveTabManagerForEvent(event: { sender: Electron.WebContents }): TabManager {
  const window = chromeWindowOf(event.sender);
  const manager = window ? tabManagersByWindowId.get(window.id) : undefined;
  if (!manager) {
    throw new Error('No window is open for this request');
  }
  return manager;
}

/**
 * Resolves the tab whose own page is `contents`, and a `TabManager` that
 * owns it — for the channels a tab's page sends about itself (Ctrl+wheel
 * zoom, a terminal's keystrokes, a PDF's marks), which must act on that
 * tab and no other.
 * @param contents The `event.sender` of the message.
 */
function resolveTabForContents(contents: Electron.WebContents): { tabId: string; manager: TabManager } | undefined {
  for (const [tabId, view] of sharedRegistry.views) {
    if (view.webContents === contents) {
      const manager = resolveTabManagerForTab(tabId);
      return manager ? { tabId, manager } : undefined;
    }
  }
  return undefined;
}

/**
 * Resolves whichever `TabManager` currently owns a specific tab id —
 * `registerTabIpc`'s terminal channels need this instead of
 * `resolveTabManagerForEvent`, since they're sent from a terminal tab's
 * own child `WebContentsView`, not the chrome's top-level one. Any
 * manager that knows about the tab works equally well here (they all
 * share the same `sharedTerminalManager`) — this just needs *a* valid one
 * to call through.
 * @param tabId The tab to find an owning window for.
 */
function resolveTabManagerForTab(tabId: string): TabManager | undefined {
  for (const manager of tabManagersByWindowId.values()) {
    if (manager.hasTab(tabId)) {
      return manager;
    }
  }
  return undefined;
}

/**
 * Creates a window and its `TabManager`, and makes it the active one.
 * @param onReady What the window shows first — it picks the window's
 *   workspace. Defaults to restoring the last saved session (the ordinary
 *   launch path); `openNewWindow` and `openWindowWithNewWorkspace` pass a
 *   workspace of the window's own instead.
 * @param position Screen position to open the window at. Omitted for the
 *   ordinary launch path, which lets the OS place it; a window opened from
 *   another lands just off it (`cascadeFrom`).
 */
function launchWindow(
  onReady: (tabManager: TabManager) => void = (tabManager) => tabManager.restoreSession(),
  position?: { x: number; y: number },
): BrowserWindow {
  const window = createMainWindow(adBlocker);
  watchTitlebarHover(window);
  if (position) {
    window.setPosition(Math.round(position.x), Math.round(position.y));
  }
  const tabManager = new TabManager(
    window,
    (state) => {
      // The page goes before its window does while closing, and a tab's focus/blur still fires in between.
      if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
        window.webContents.send(IpcChannel.TabsStateChanged, state);
      }
      // Every change any window makes reaches here (workspaces added, removed or switched, windows closing).
      syncOpenNewWindowMenu();
      let secretsTabs = 0;
      for (const tab of sharedRegistry.states.values()) {
        secretsTabs += tab.kind === 'secrets' ? 1 : 0;
      }
      secretsLocker?.secretsTabCount(secretsTabs);
    },
    bookmarkStore,
    sessionStore,
    sharedRegistry,
    sharedTerminalManager,
    highlighterController,
    commentController,
    penController,
    textBoxController,
    historyController,
    bookmarksController,
    getSecretsController(),
    adBlocker,
    workspaceImageStore,
    siteTraceService,
    getSearchService(),
    recentSearchStore,
    elementEditController,
    () => settingsStore.get(),
  );

  tabManagersByWindowId.set(window.id, tabManager);

  window.on('focus', () => {
    activeTabManager = tabManager;
  });
  activeTabManager = tabManager;

  window.on('resize', () => tabManager.updateBounds());
  // Only a window the user could see leaves its sidebars for the next launch. Last one closed wins.
  window.on('close', () => {
    if (window.isVisible()) {
      sessionStore.recordSidebars(tabManager.getSidebarLayout());
    }
  });
  window.on('closed', () => {
    tabManager.dispose();
    tabManagersByWindowId.delete(window.id);
    // `SessionStore.scheduleSave` debounces its actual disk write — flush
    // it immediately here rather than let a just-scheduled write get cut
    // off by the process exiting before its timer fires.
    sessionStore.flush();
  });
  window.webContents.once('did-finish-load', () => onReady(tabManager));

  // Drives WindowControls' maximize/restore icon — the frameless window has
  // no native titlebar to show that state itself (see MainWindow.ts).
  const sendMaximized = (isMaximized: boolean): void => {
    if (!window.webContents.isDestroyed()) {
      window.webContents.send(IpcChannel.WindowStateChanged, { isMaximized });
    }
  };
  window.on('maximize', () => sendMaximized(true));
  window.on('unmaximize', () => sendMaximized(false));
  return window;
}

/**
 * Opens a new window on a workspace no window shows yet — the work behind the toolbar's "Open new window" button
 * (`PortalogiaApi.openNewWindow`, via `registerOpenNewWindowIpc`) and the "Open New Window" menu item. Each window
 * shows a workspace of its own, so there are never more windows than workspaces: it picks the first free one after
 * the source window's, wrapping round, and does nothing when every workspace is already open somewhere.
 * @param sourceManager The window it's opened from, or `null` (the new window then takes the first free workspace).
 */
function openNewWindow(sourceManager: TabManager | null): void {
  const freeIds = sharedRegistry.freeWorkspaceIds();
  if (freeIds.length === 0) {
    return;
  }
  const order = Array.from(sharedRegistry.workspaces.keys());
  const sourceIndex = sourceManager ? order.indexOf(sourceManager.getState().activeWorkspaceId) : -1;
  const after = (id: string): number => (order.indexOf(id) - sourceIndex + order.length) % order.length;
  const [workspaceId] = [...freeIds].sort((a, b) => after(a) - after(b));
  if (workspaceId === undefined) {
    return;
  }
  launchWindow((tabManager) => tabManager.switchWorkspace(workspaceId), sourceManager ? cascadeFrom(sourceManager) : undefined);
}

/**
 * Enables "Open New Window" in the menu — and so its Ctrl+Shift+O, which a disabled item doesn't fire — only while
 * some workspace is open in no window: there must be more workspaces than windows for a new one to have its own.
 */
function syncOpenNewWindowMenu(): void {
  const item = Menu.getApplicationMenu()?.getMenuItemById(OPEN_NEW_WINDOW_MENU_ID);
  if (item) {
    item.enabled = sharedRegistry.freeWorkspaceIds().length > 0;
  }
}

/**
 * Opens a new window with a new workspace of its own (File > New Window). With the workspaces at their limit it
 * shows a free one instead (`TabManager.createWorkspace`), and with none free it doesn't open at all: there'd be
 * nothing for it to show.
 */
function openWindowWithNewWorkspace(): void {
  if (sharedRegistry.workspaces.size >= MAX_WORKSPACES && sharedRegistry.freeWorkspaceIds().length === 0) {
    return;
  }
  launchWindow((tabManager) => tabManager.createWorkspace(), activeTabManager ? cascadeFrom(activeTabManager) : undefined);
}

/** How far down and right of its source window a window opened from it lands. */
const CASCADE_OFFSET_PX = 32;

/**
 * Where a window opened from another should go: a little down and right of it, so it doesn't land exactly on top
 * (left to the OS, a new window is centred, which is just where an unmoved source window already is) and look as if
 * nothing opened. `undefined`, for the OS to place, when the source is maximized or full screen.
 * @param sourceManager The window it's opened from.
 * @returns The new window's position, or `undefined`.
 */
function cascadeFrom(sourceManager: TabManager): { x: number; y: number } | undefined {
  const source = BrowserWindow.getAllWindows().find((window) => tabManagersByWindowId.get(window.id) === sourceManager);
  if (!source || source.isDestroyed() || source.isMaximized() || source.isFullScreen()) {
    return undefined;
  }
  const [x = 0, y = 0] = source.getPosition();
  return { x: x + CASCADE_OFFSET_PX, y: y + CASCADE_OFFSET_PX };
}

/**
 * Starts watching for copies made in the app (`CopyNotifier`), each announced in the stat bar of the tab it came from
 * as "Copied N bytes".
 */
function startCopyNotifier(): void {
  const notifier = new CopyNotifier({
    readClipboard: async () => {
      const [text, items] = await Promise.all([electronClipboard.readText(), electronClipboard.read()]);
      const types = items.flatMap((item) => item.types);
      return {
        signature: `${types.join(',')}\n${text}`,
        // Text is counted as UTF-8; a picture with no text, as the PNG the clipboard gives it as.
        bytes: async () => {
          if (text !== '') {
            return Buffer.byteLength(text, 'utf8');
          }
          const picture = items.find((item) => item.types.includes('image/png'));
          return picture ? (await picture.getType('image/png')).size : 0;
        },
      };
    },
    isAppFocused: () => BrowserWindow.getFocusedWindow() !== null,
    announce: (bytes, source) => {
      const tab = source ? resolveTabForContents(source) : undefined;
      if (tab) {
        tab.manager.showCopied(tab.tabId, bytes);
        return;
      }
      // The chrome, or no page known: the active tab of the window the copy happened in.
      const window = (source && chromeWindowOf(source)) || BrowserWindow.getFocusedWindow();
      const manager = window ? tabManagersByWindowId.get(window.id) : activeTabManager;
      manager?.showCopied(null, bytes);
    },
    setInterval: (callback, ms) => setInterval(callback, ms),
    setTimeout: (callback, ms) => setTimeout(callback, ms),
  });
  // A page's copy or cut, from its preload (or the chrome's): announced even when the text is the same as before.
  // Only from this app's own windows and tabs: any other page (an overlay, a popup) has no copy of its own to report.
  ipcMain.on(IpcChannel.TabPageCopied, (event) => {
    if (resolveTabForContents(event.sender) || chromeWindowOf(event.sender)) {
      notifier.notePageCopy(event.sender);
    }
  });
  notifier.start();
}

/**
 * Registers the renderer-facing half of `openNewWindow` — see its own doc comment. Fire-and-forget: the only result is
 * a new window appearing (or not, with every workspace open).
 */
function registerOpenNewWindowIpc(): void {
  ipcMain.on(IpcChannel.WindowOpenNew, (event) => {
    const sourceWindow = chromeWindowOf(event.sender);
    const sourceManager = sourceWindow ? tabManagersByWindowId.get(sourceWindow.id) : undefined;
    openNewWindow(sourceManager ?? null);
  });
}
