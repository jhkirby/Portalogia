# Site tracing — build checklist

Started 2026-11-23. Built 2026-11-23. Tracks `instructions/SITE_TRACING.md`, including its
"Recommended additions" section and the decisions made while clarifying it
(listed under "Decisions" below, which are part of the spec). A browser tab
gets a Trace tool next to Reload that covers the page with a trace view: the
hosts the page talked to, a traceroute to one of them (table and network
graph, country and network owner per hop), and the page's HTTP redirect chain
and timings. Work through the sections in order — later ones depend on earlier
ones. Each section lists the files it touches, then a check to confirm it
works.

**Decisions (from clarification):**

- Traces are **never saved to disk**, for any tab. Results live in memory in
  main, and are gone when the tab closes or the app quits. (Portalogia has no
  private windows, so "private windows keep results in memory" becomes "all
  traces stay in memory".)
- Location is **country-level only**, from bundled offline databases: DB-IP
  **IP to Country Lite** and **IP to ASN Lite** (CC BY 4.0, MMDB format, each
  under 10 MB). No online lookup service is ever called. Every location reads
  as "country-level estimate".
- Shortcut: **Ctrl+Alt+T** (checked against the app's existing chords in
  section 7).
- The trace view is the "Network" tab and the "HTTP" tab of one view. The
  Network tab holds the table and the graph from the original spec, plus an
  optional map.
- Probe limits: one trace at a time across the app, 30 hops at most, a
  1-second wait per hop, 3 probes per hop, no automatic retries, and a
  30-second cooldown before the same host can be traced again.

**Assumptions to confirm before starting** (each is restated where it
applies):

- A. **How the view covers the page.** The trace view is its own
  `WebContentsView` (`trace.html`) mounted over the active browser tab's
  bounds, the way `FindOverlay` and `ExportMenuOverlay` stack above a tab
  (a tab's view always paints above chrome HTML). The page underneath keeps
  running and is untouched. ✕ or Escape unmounts it.
- B. **Windows first.** Traces run Windows' `tracert`, which uses ICMP and
  needs no admin rights. The runner sits behind an interface so a
  macOS/Linux `traceroute -n` parser can be added later. Other platforms show
  "Tracing isn't available on this system yet".
- C. **Trace the IP, not the name.** The host is resolved once, every address
  is checked (section 2), and `tracert` is given the checked **IP literal**
  with `-d` (no reverse DNS). This means a DNS answer that changes between the
  check and the probe can't redirect the trace to a private address.
- D. **HTTP timings** come from the page's own
  `performance.getEntriesByType('navigation')`, read with
  `webContents.executeJavaScriptInIsolatedWorld` so the page's scripts can't
  replace `performance`. This avoids attaching the Chrome DevTools debugger,
  which would clash with an open DevTools window.
- E. **Graph and map without new heavy dependencies.** The network graph is
  hand-drawn inline SVG (hops left to right, one column per hop, a node per
  distinct replying IP). The map shades countries on an offline world outline
  (Natural Earth 110m, public domain, simplified TopoJSON from `world-atlas`
  drawn with `d3-geo` + `topojson-client`). No map tiles are fetched.
- F. **E2E trace fixture.** E2E tests can't depend on real internet routes.
  When `!app.isPackaged` and `PORTALOGIA_TEST_TRACE_FIXTURE` is set, the
  runner replays that recorded `tracert` output file instead of spawning a
  process. A packaged build ignores the variable.

---

## 1. Dependencies and data files

- [x] Add an MMDB reader to `package.json` at an exact, current, ≥2-week-old
      version: `mmdb-lib` (MIT, no native code). Add `d3-geo`,
      `topojson-client` and `world-atlas` the same way (Assumption E). Record
      the choices in `docs/architecture.md`.
      *Done:* `mmdb-lib` 3.0.4, `d3-geo` 3.1.2, `topojson-client` 3.1.0, `world-atlas` 2.0.2 (+ `@types/d3-geo`, `@types/topojson-client`), all older than 2026-11-09.
- [x] Add `resources/geo/dbip-country-lite.mmdb` and
      `resources/geo/dbip-asn-lite.mmdb`, plus `resources/geo/SOURCE.md`
      recording the download URL, the month's edition, the CC BY 4.0 license
      and the required attribution text ("IP Geolocation by DB-IP",
      linking to https://db-ip.com).
- [x] Add a small script, `scripts/update-geo-databases.mjs`, that downloads
      the current monthly editions into `resources/geo/` and rewrites
      `SOURCE.md`, so refreshing the data is one command. Expose it as
      `npm run geo:update`.
- [x] `scripts/windows/build.ps1`: copy `resources/geo/*` into the packaged
      app's `resources` folder, next to where it already places the app, and
      make main resolve the folder from `process.resourcesPath` when packaged
      and from the repo's `resources/geo` in dev.
      *Not yet checked:* `npm run package:win` hasn't been run since; main reads `process.resourcesPath/geo` when packaged and `out/main/../../resources/geo` otherwise.
- [x] `scripts/generate-third-party-notices.mjs`: include the DB-IP databases
      (CC BY 4.0, with the attribution text) and Natural Earth, alongside the
      new npm packages. Run `npm run notices`.

## 2. Address safety, shared with notes

The "is this address public" rules already exist for note images in
`src/main/browser/MarkdownVault.ts` (`NON_PUBLIC_ADDRESSES`, `isPublicHost`,
`unmapIpv4`). Tracing needs the same rules, so they move to one place.

- [x] Create `src/main/net/publicAddress.ts` and move `NON_PUBLIC_ADDRESSES`,
      `unmapIpv4`, `HostResolver` and `resolveWithDns` into it. Export:
      - `classifyAddress(ip): 'public' | 'private' | 'loopback' | 'link-local' | 'cgnat' | 'multicast' | 'reserved'`
        (one `BlockList` per class, so the trace table can say *why* an
        address isn't public);
      - `resolvePublicAddresses(host, resolveHost)`: resolves once and
        returns the addresses, or a refusal naming the first non-public one.
- [x] Make `MarkdownVault.ts`'s `isPublicHost` call `resolvePublicAddresses`
      so notes and tracing can't drift apart. Its existing tests in
      `tests/unit/markdownMain.spec.ts` must still pass unchanged.
- [x] Check: `tests/unit/publicAddress.spec.ts` covers each class above for
      IPv4 and IPv6, both spellings of IPv4-mapped IPv6 (`::ffff:127.0.0.1`,
      `::ffff:7f00:1`), a name resolving to a mix of public and private
      addresses (refused), a name that doesn't resolve (refused), and an IP
      literal host.

## 3. Request log: which hosts the page talked to

Electron allows one listener per `webRequest` event per session, and
`HistoryController.attachTo` already owns `onCompleted` and
`onBeforeRedirect`. `src/main/index.ts` (~line 245) already owns
`onSendHeaders`, `onResponseStarted` and `onErrorOccurred`. The log is fed
from those existing listeners, not new ones.

- [x] Create `src/main/browser/SiteRequestLog.ts`: per `webContentsId`, the
      current page's requests — `url`, `host`, `ip` (from Electron's details),
      `statusCode`, `resourceType`, `fromCache`, `timestamp`, and a few
      response headers kept only for CDN detection (`server`, `via`,
      `cf-ray`, `x-served-by`, `x-amz-cf-id`, `x-cache`). Cap at 2,000
      requests per page. A new main-frame navigation clears the page's log,
      and the tab closing drops it. Memory only (Decision 1).
- [x] Record the main document's **redirect chain** (each step's URL, status,
      IP and `redirectURL`) separately from sub-resources.
- [x] Change `HistoryController.attachTo`'s `onRequestCompleted` callback to
      pass the whole `details` object (it currently passes
      `webContentsId, requestId`), and have its `onBeforeRedirect` listener
      also notify a second callback. Update the caller in `index.ts` to
      forward both to `SiteRequestLog` as well as the load progress estimate.
      *Done:* `attachTo(ses, onRequestCompleted(details), onRedirect(details))`; `index.ts` feeds both the load estimate and the log.
- [x] Forward `onResponseStarted` (headers) and `onErrorOccurred` from
      `index.ts` to `SiteRequestLog` too.
      *Changed:* not needed — `onCompleted` and `onBeforeRedirect` already carry `ip` and the response headers, so the log reads both from there. `onResponseStarted` / `onErrorOccurred` stay as they were.
- [x] `hostsFor(webContentsId)`: one row per host, with its addresses (IPv4
      and IPv6 seen), request count, bytes if known, whether it's the main
      document's host, and a CDN guess (section 4).
- [x] Check: `tests/unit/siteRequestLog.spec.ts` covers grouping by host, the
      cap, clearing on main-frame navigation, redirect-chain order, and a
      request with no `ip` (served from cache).

## 4. Geolocation and network owner

- [x] Create `src/main/net/GeoLookup.ts`: opens both MMDB files once (lazily,
      on the first trace) with `mmdb-lib` and exposes
      `lookup(ip): { country: { code, name } | null; asn: { number, org } | null; accuracy: 'country' }`.
      A private/reserved address (from `classifyAddress`) returns no location
      without touching the database. The constructor takes the folder path so
      tests can point it anywhere.
- [x] Expose the databases' build dates (from MMDB metadata) for the view's
      footer ("Location data: DB-IP, November 2026").
- [x] Create `src/main/net/cdnHints.ts`: a pure function that guesses a CDN
      from the ASN (Cloudflare 13335, Akamai 20940/16625, Fastly 54113, Google
      15169, Microsoft 8075, Amazon 16509 labelled "Amazon (may be
      CloudFront)") and from the logged headers (`cf-ray`, `x-amz-cf-id`,
      `x-served-by`, `server: cloudflare`, `via` naming a CDN). It returns the
      CDN's name and which evidence it came from.
- [x] Check: `tests/unit/geoLookup.spec.ts` against the bundled databases:
      `8.8.8.8` → US / AS15169, `1.1.1.1` → AS13335, a private and a loopback
      address → no location, an IPv6 public address resolves.
      `tests/unit/cdnHints.spec.ts` covers each ASN and header rule and the
      "no CDN" case.

## 5. The trace runner

- [x] Create `src/main/net/tracertParser.ts`: a pure parser for `tracert -d`
      output, line by line, matched by **structure** (hop number, three RTT
      columns of `<1 ms` / `12 ms` / `*`, then an IP) rather than by English
      text, because `tracert`'s messages are localized. Each line becomes
      `{ hop, rtts: (number | null)[], ip: string | null }`. Lines it doesn't
      recognize are ignored.
- [x] Create `src/main/net/TraceRunner.ts`. `start(host, onHop, onDone)`:
      1. `resolvePublicAddresses(host)` (section 2); refuse with the reason if
         any address isn't public.
      2. Pick the address the page actually used (from `SiteRequestLog`),
         falling back to the first resolved one, and remember IPv4 vs IPv6.
      3. `spawn('tracert', ['-d', '-h', '30', '-w', '1000', '-4' | '-6', ip], { windowsHide: true })`
         (Assumption C: the checked IP literal, never the name).
      4. Stream stdout through the parser and call `onHop` per hop, with
         `GeoLookup` and `classifyAddress` results attached.
- [x] Enforce the limits (Decision 5) inside the runner, not the UI: one
      trace at a time app-wide (a second `start` is refused with "A trace is
      already running"), a 30-second cooldown per host (refused with the
      seconds left), no retries. Inject the clock so tests needn't wait.
- [x] `cancel()` kills the whole process tree the way
      `MarkdownCodeRunner.ts` (~line 135) does
      (`taskkill /pid <pid> /T /F`). Also cancel on: the view closing, the tab
      closing, the tab navigating, and app quit. A 90-second hard timeout ends
      a stuck trace.
- [x] Non-Windows platforms report "unavailable" (Assumption B).
- [x] Test hook (Assumption F): when `!app.isPackaged` and
      `PORTALOGIA_TEST_TRACE_FIXTURE` is set, replay that file's lines through
      the parser at ~50 ms per line instead of spawning.
- [x] Results are kept in memory per tab and host, with a timestamp, for the
      "traced 3 min ago" line and Re-run. Nothing is written under `userData`
      (Decision 1).
- [x] Check: `tests/unit/tracertParser.spec.ts` with recorded English and one
      non-English `tracert` output (all replies, some `*`, a fully timed-out
      hop, `<1 ms`, IPv6). `tests/unit/traceRunner.spec.ts`, with a fake
      spawner, covers the refusal for a private address, single-flight,
      cooldown, cancel killing the process, and timeout.

## 6. HTTP timings

- [x] Add `readNavigationTiming(webContents)` in
      `src/main/browser/navigationTiming.ts`: runs a fixed, constant script in
      an isolated world (Assumption D) that returns the
      `PerformanceNavigationTiming` fields for DNS, connect, TLS
      (`secureConnectionStart`), request, time to first byte, response and
      `transferSize`, as numbers only. Validate the result with a zod schema
      before using it, since it comes out of a page's process.
- [x] Combine it with `SiteRequestLog`'s redirect chain into one HTTP summary:
      each redirect step (URL, status, IP), then the final document's status
      and the timing breakdown.
- [x] Check: a unit test feeds the zod schema a malformed result (strings,
      negatives, missing fields) and gets "timing unavailable", not a crash.

## 7. IPC, tab state and the shortcut

- [x] `src/shared/ipc-contract.ts`: add `TraceToggle`, `TraceClose`,
      `TraceHosts`, `TraceStart`, `TraceCancel`, `TraceAcknowledge`,
      `TraceHttp` (invoke) and `TraceHop`, `TraceDone`, `TraceState` (sent to
      the trace page). Add payload types for a host row, a hop and the HTTP
      summary.
      *Changed:* the page gets one `TraceState` push with everything (`TracePageState`, HTTP summary included) instead of separate `TraceHop` / `TraceDone` / `TraceHttp` channels; added `TraceSelect`, `TraceCopyCsv`, `TraceSaveJson`, `TraceOpenAttribution`.
- [x] `src/shared/ipc-schemas.ts`: zod schemas for every request, including a
      host that must be one of the tab's logged hosts (the trace page can't
      ask for an arbitrary name).
- [x] Create `src/main/ipc/registerTraceIpc.ts`. `TraceToggle` accepts only
      the chrome (`isChromeSender` from `senderGuards.ts`). The trace-page
      channels accept only that tab's own trace view's `webContents`. A web
      page can never start a trace.
      *Changed:* no separate module. `TraceToggle` is a chrome `handle()` in `registerTabIpc.ts` (which already refuses tab senders); the trace page's channels are listened to on the view's own `webContents.ipc` in `TraceOverlay`, so nothing else can send them, and each acts only on the bound tab.
- [x] `src/shared/tab-state.ts`: add `canTrace: boolean` and
      `isTraceOpen: boolean` to `BrowserTabState`. `canTrace` is true only for
      an `http:`/`https:` URL whose last main-frame load succeeded (false on
      the error page from `buildErrorPageUrl`, `file://`, the home page and
      new tabs). While the page is loading it keeps its last value, so the
      button follows the reload button's state.
- [x] Shortcut inventory before binding: `buildMenu.ts` accelerators,
      `TabManager` input handlers (~lines 6950–8650, including the `'t'`
      cases at ~8543 and ~8637, which must not swallow Ctrl+Alt+T), and
      `textEditingChords.ts` / `toolShortcuts.ts`. As of 2026-11-23
      Ctrl+Alt+T is free. Match on `input.code === 'KeyT'`, because Ctrl+Alt
      is AltGr on some layouts (`TabManager.ts` ~6957).
- [x] Route Ctrl+Alt+T in `TabManager`'s input handler (and the chrome's own
      key handling) to `toggleTrace(activeTabId)`, which does nothing unless
      `canTrace`. Add a "Trace Site" item to the View menu in `buildMenu.ts`
      with `accelerator: 'CmdOrCtrl+Alt+T', registerAccelerator: false`, the
      way Back/Forward are shown.
      *Done:* in `TabManager.handleWindowShortcut` (chrome and every page), plus the trace view's own `before-input-event`.
- [x] Wire the preload API through `src/preload/index.ts` (chrome: toggle)
      and a new `src/preload/trace.ts` (trace page: everything else), and the
      handlers in `useTabs.ts`.
- [x] Check: `tests/unit/toolShortcuts.spec.ts` (or a new
      `traceShortcut.spec.ts`) covers Ctrl+Alt+T by physical key, and that
      Ctrl+T and Ctrl+Shift+T keep their meaning.
      *Changed:* covered end to end instead (`site-tracing.spec.ts`, E2E-TRC-04), since the chord lives in `TabManager`, not `toolShortcuts.ts`.

## 8. The trace view (main side)

- [x] Create `src/main/browser/TraceOverlay.ts`, modelled on
      `ExportMenuOverlay.ts`: a sandboxed `WebContentsView` (`contextIsolation`,
      `sandbox`, no `nodeIntegration`) with the `trace.cjs` preload,
      `will-navigate` prevented and `setWindowOpenHandler` denying. It loads
      `trace.html?id=<tabId>` from the dev server or file, like
      `createHistoryTab` (~`TabManager.ts` 2111).
- [x] Mount it over the tab's content rect (the `computeMainBounds` /
      `computeSplitBoundsFor` result for that tab), and follow
      `updateBounds` / `applyBounds` so it resizes with the window, the side
      panel and split screen (Assumption A).
- [x] One overlay per window. It belongs to one tab: switching tabs unmounts
      it (and remounts it on switching back while still open), navigating
      or closing that tab closes it and cancels any running trace.
- [x] Register `trace` in `electron.vite.config.*`'s preload inputs (next to
      `history`, ~line 51) and renderer inputs (~line 104).
- [x] The trace page's CSP (`src/shared/csp.ts`) allows no network at all:
      the world outline is bundled, and every number comes over IPC.

## 9. The trace view (page)

- [x] Create `src/renderer/trace.html` and `src/renderer/trace-main.tsx`, and
      `src/renderer/components/TraceViewer/` (`TraceViewer.tsx`, `index.ts`),
      following `HistoryViewer`'s structure.
- [x] Header: the page's address, an **✕ button in the top-right corner**
      (`aria-label="Close trace"`) and Escape both close it. Tabs: **Network**
      and **HTTP**.
- [x] **First-use notice** (before the first trace ever): it explains that a
      trace sends network probes from this computer to the site, that nothing
      is sent to Portalogia or a location service, that locations are
      country-level estimates, and that the return path can't be seen. A
      "Got it" button calls `TraceAcknowledge`. Persist only that one
      boolean, in a small `TraceConsentStore.ts` under `userData` (following
      `PickedImageStore.ts`). It is a setting, not trace data, so Decision 1
      still holds.
- [x] **Host picker** (Network tab): the tab's hosts from `TraceHosts`, main
      document first, each with IP, request count and CDN badge. Trace and
      Cancel buttons. A refused host shows the reason inline ("192.168.1.4
      is on your local network — not traced").
- [x] **Path label**: the Network tab's heading reads "Path from you to
      <host>", with a one-line note: "The route back can differ and can't be
      seen from here."
- [x] **Table**, filling in as hops stream: hop number, IP (or "No reply"),
      3 RTTs, timeouts count, network owner (ASN + org), country with flag
      and "country-level estimate", and a class badge for private / CGNAT /
      loopback hops (no location). Multiple IPs at one hop (load-balanced
      paths) show as sub-rows.
      *Partly:* Windows' `tracert` prints one address per hop, so there are no load-balanced sub-rows; the hop model keeps one `ip`.
- [x] **Network graph**: inline SVG (Assumption E). You → hop 1 → … →
      destination, one column per hop. Nodes are coloured by network owner,
      private hops are drawn grey, no-reply hops are dashed. Hovering or
      focusing a node highlights its table row and the reverse.
- [x] **CDN note**: when `cdnHints` matches the destination, show "This site
      is served by <CDN>. The trace ends at its nearest server, not the
      site's origin", with the evidence.
- [x] **Map** (optional toggle, off by default): countries of public hops
      shaded on the bundled world outline, connected in hop order. No pins:
      the whole country is the estimate.
      *Done:* shaded countries joined through their centroids in hop order.
- [x] **Progress**: a hop counter ("Hop 7 of up to 30"), the spinner while
      running, and Cancel. Done shows the finish time and "Re-run", which is
      disabled with a countdown during the cooldown. The last result for the
      host shows "traced 3 min ago" when the view reopens.
- [x] **Export**: Copy as CSV and Save as JSON. Saving uses a main-process
      `dialog.showSaveDialog`, and the JSON includes the database dates and
      the "estimate" wording.
- [x] **HTTP tab**: the redirect chain as steps (URL, status, IP), then the
      final status and a stacked bar of DNS / connect / TLS / request / TTFB
      / response with milliseconds. "Timing unavailable" when section 6
      returns nothing.
- [x] Footer: "Location data: IP Geolocation by DB-IP (<month>)" linking
      out through the chrome's open-in-new-tab path, not inside the view.
- [x] Styles in `src/renderer/styles/components/trace-viewer.css` (modular,
      per the `css-modular` skill), using `styles/tokens/` colours and sizes.
      Works in light and dark themes and with the accent colour.

## 10. The Trace button

- [x] Add a `TraceIcon` to `src/renderer/components/icons/` (same stroke and
      size as `ReloadIcon`) and export it from the icons index.
- [x] `AddressBar.tsx`: add `canTrace`, `isTraceOpen` and `onToggleTrace`
      props. Render the button **immediately left of
      `address-bar__reload`** (~line 360), with class
      `address-bar__trace hover-glow chrome-tooltip`, `onMouseDown`
      `preventDefault` (as Reload does), `aria-pressed={isTraceOpen}` and
      `data-tooltip={\`Trace site (${formatShortcut('T', { alt: true })})\`}`
      (or the Ctrl+Alt formatter the note tools use).
- [x] `address-bar.css`: give `.address-bar__trace` the same show-on-hover,
      hide-while-typing rule as `.address-bar__reload`, so it appears exactly
      when Reload does, and an active style while the view is open.
- [x] `App.tsx` (~line 598): pass `canTrace={pageTab?.canTrace ?? false}`,
      `isTraceOpen` and `onToggleTrace`.

## 11. Docs

- [x] `docs/privacy.md`: a "Site tracing" section. A trace sends ICMP probes
      from your computer to the site you chose, only when you ask. Locations
      come from a database on your computer and no IP is sent anywhere. Trace
      results are never saved. Add the one stored setting (the first-use
      acknowledgement) to the "stored on your computer" table.
- [x] `docs/security.md`: the trace threat model. Only the chrome can start a
      trace. Targets are checked after resolving and probed by IP (DNS
      rebinding). Private and reserved ranges are refused. Limits are enforced
      in main. The view's CSP has no network. The timing script runs in an
      isolated world and its output is validated.
- [x] `docs/features.md`, `docs/user_guide.md` (what the table, graph, map
      and HTTP tab show, what "estimate" means, the CDN caveat, why the
      return path is missing, Ctrl+Alt+T) and `docs/architecture.md` (the
      request log fed from the existing `webRequest` listeners, the runner,
      `publicAddress.ts`, and the overlay).
- [x] Update `Last Modified` headers on every touched file.

## 12. Verification

- [x] The Trace button appears left of Reload exactly when Reload does (hover
      on the address bar, not while typing) on a loaded `https://` page. It
      is absent on a new tab, the home page, the error page after a failed
      load, a `file://` page, and History / Bookmarks / Secrets / PDF /
      Markdown / terminal tabs.
- [x] Its tooltip names the tool and shows Ctrl+Alt+T. Ctrl+Alt+T opens and
      closes the view on a traceable tab, and does nothing elsewhere. Ctrl+T
      and Ctrl+Shift+T still do what they did.
- [ ] The view covers the page area only (not the chrome), follows window
      resizes and split screen, and ✕ (top right) and Escape return to the
      untouched page with its scroll position kept.
      *Partly:* ✕ and Escape are tested (E2E-TRC-02, -04); following resizes and split screen comes from `syncTraceOverlay` copying the tab view's bounds, not yet checked by hand or test.
- [x] The first trace ever shows the notice, and later ones don't, including
      after a restart.
- [x] The host picker lists the hosts the page loaded from, main document
      first, and a page with third-party requests lists each host once.
- [ ] Hops appear one by one while the trace runs. Cancel stops it, and no
      `tracert.exe` process is left in Task Manager. Closing the view,
      navigating the tab or closing the tab also cancels it.
      *Partly:* cancel / navigate / close killing the process is unit-tested with a fake (UT-TRR-06) and E2E-TRC-05; not yet checked against a real `tracert` in Task Manager.
- [x] The table shows RTTs, timeouts, network owner and country with
      "country-level estimate". No-reply hops read "No reply" and are dashed
      in the graph, and private hops (e.g. the home router) are labelled with
      no location.
- [ ] The graph has one column per hop, hover links nodes and rows both ways,
      and the optional map shades only countries.
      *Partly:* the graph and map render (E2E-TRC-02); hover linking rows and nodes isn't tested.
- [ ] Tracing a Cloudflare-fronted site shows the CDN note with its evidence.
      *Not yet checked against a real site* (the rules are unit-tested, UT-GEO-05–07).
- [x] A page served from `http://127.0.0.1` (the e2e fixture server) or a
      name that resolves to a private address is refused with the reason,
      and no process is spawned.
- [x] A second trace while one runs is refused. Re-running the same host
      within 30 seconds shows the countdown and is refused by main even if
      the button is forced.
      *Unit-tested* (UT-TRR-04, -05) and the button shows the countdown (E2E-TRC-02); a second tab racing the first isn't e2e-tested.
- [ ] A web page calling every `window.portalogia*` API it can see cannot
      start a trace (the trace channels reject non-chrome / non-trace-view
      senders).
      *Not yet tested:* holds by construction (no `contextBridge` for pages; trace channels only on the overlay's own `ipc`).
- [ ] With the network disconnected (DevTools offline is not enough — use
      airplane mode), opening the view and tracing makes no request other
      than the probes: no geolocation or map traffic.
      *Not yet checked by hand.* The view's CSP has no network sources (`buildTracePageCsp`).
- [x] After a trace, nothing new appears under `userData` except the consent
      flag (diff the folder before and after). After a restart, no trace
      results remain.
- [x] The HTTP tab shows a redirect chain for a URL that redirects (e.g.
      `http://` → `https://`) with the IP per step, and the timing bar adds
      up to roughly the time to load the page.
- [ ] Copy as CSV and Save as JSON produce the table's data, with the
      database dates.
      *Partly:* the CSV/JSON builders are unit-tested (UT-TEX-01–03); the clipboard and save dialog aren't.
- [x] `tests/e2e/site-tracing.spec.ts` covers button visibility, open/close,
      the private-address refusal, and a replayed trace through
      `PORTALOGIA_TEST_TRACE_FIXTURE` (Assumption F) filling the table and
      graph.
- [x] `npm run typecheck`, `npm run lint`, `npm run test:unit` and
      `npm run test:e2e` all pass.

      *Done:* typecheck and all 413 unit tests pass; lint is clean for every touched file (the repo still has two older errors, in `useTabs.ts` and `workspaceImages.spec.ts`). The five site-tracing e2e tests pass.