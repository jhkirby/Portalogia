# Search engine results — build checklist

Started 2026-12-09. Tracks `instructions/search_engine_results.md`, including
its "Decisions" section, which is part of the spec and overrides the notes
above it where they conflict. The address bar gets a URL/Search mode toggle;
a search in Search mode opens Portalogia's own results page (Websites, Images,
Videos) filled from the Brave Search API's free tier, instead of Google's
page. A toolbar button sends searches to Google instead, and the app falls
back to Google by itself when the month's free quota is used up. Work through
the sections in order — later ones depend on earlier ones. Each section lists
the files it touches, then a check to confirm it works.

**Decisions (from clarification):**

- Results come from the **Brave Search API, free tier** only (web, image and
  video endpoints). No paid services, no scraping, no restyling of Google's
  page. The source sits behind a provider interface so a self-hosted SearXNG
  can be added later.
- **Safe search is always `strict`**, on every endpoint, hard-coded in main.
  There is no setting for it anywhere.
- **Address bar toggle**: a button at the bar's right end switches URL mode
  and Search mode, with a tooltip and **Ctrl+Shift+L**. Every new tab and
  every launch starts in **URL mode**. In URL mode, text that isn't a URL
  only shows a hint ("Not a URL. Press Ctrl+Shift+L to search"). Search mode
  stays on for that tab until toggled back.
- **Google button**, immediately left of the split-screen button in
  `PageActions`, toggles a persisted setting: while on, Search mode goes to
  Google instead of the results page.
- **No infinite scroll** anywhere. Each category has a **Load more** button
  that makes one new request and appends the next batch. Categories are
  fetched only when opened.
- **Brave's terms (Search API Terms of Use, 1 Sep 2026) shape three rules:**
  - Results are kept only **in RAM, per tab, for that tab's last results
    page** (the "transient storage required for operation" that clause
    3(b)(i) allows), so Back and Reload to it cost no request. They're
    dropped when the tab searches again, goes somewhere other than that
    results page and its own Back/Forward, or closes, and when the app
    quits. Search results are **never written to disk**: no cache file, no
    session entry, no logs.
  - **No real API responses in the repo or the tests.** Test data is
    hand-written JSON in the same shape, with made-up titles and
    `example.com` URLs.
  - **No Brave attribution** is shown. It's optional (clause 4(d)), and the
    only allowed form is Brave's exact "POWERED BY BRAVE" mark, so the app
    shows nothing rather than its own wording.
- **Key sources**: in dev, `BRAVE_SEARCH_API_KEY` from the repo's `.env`,
  read when the app runs; otherwise the key saved through the results page's
  Connect form. Each person uses their own key; one is never shipped in a
  build (clause 3(a)).
- **Quota used up**: searches fall back to Google, the toggle is disabled
  (tooltip: quota used up, resets on <date>), and the address bar behaves
  like a normal browser bar (URLs open, other text searches Google). The
  toggle comes back on when the quota resets.
- **Websites**: no column headers; one neat row per result with title, full
  URL and a bookmark indicator/toggle. Batches of **20**. Filter bar matches
  title and URL, live, on loaded rows only.
- **Images**: filters for **time, size and type** (no colour, no usage
  rights). Centred viewer with source URL, visit button, download (save
  dialog every time) and ✕.
- **Videos**: grid **3 wide**, title above a large thumbnail, URL below;
  clicking opens the page. Filter bar as for websites.

**Assumptions to confirm before starting** (each is restated where it
applies):

- A. **The results page lives in the browser tab.** A search loads
  `portalogia://search/?q=<query>&type=web` in the tab itself, so Back,
  Forward, Reload and history work, and clicking a result navigates the same
  tab like any results page. The `portalogia://` protocol handler (already
  serving `portalogia://home/`, `src/main/index.ts` ~line 297) serves the
  built `search.html` and its assets; in dev it proxies them from the Vite
  dev server. Web pages cannot navigate to `portalogia://search` themselves
  (section 4), so a site can't spend your quota.
- B. **The API key is entered on the results page.** Portalogia has no
  Settings page, so the first search with no key shows a "Connect Brave
  Search" form in place of results, with a link to Brave's sign-up page. The
  key is encrypted with `safeStorage` (the same `SecretCipher` interface
  `SecretStore` uses) in its own file, `search-key.json`, **not** in the
  user's Secrets vault, and is never sent to any renderer. The page only
  learns whether a key is set. In dev, a `BRAVE_SEARCH_API_KEY` in the
  repo's `.env` is used when no key is saved, so the form never appears.
  The `.env` is read **when the app runs** with `process.loadEnvFile`, never
  through electron-vite's `MAIN_VITE_` / `import.meta.env`, which would copy
  the key into the built `out/main/index.js`.
- C. **Quota is read from Brave's response headers.** Brave returns
  `X-RateLimit-Limit`, `X-RateLimit-Remaining` and `X-RateLimit-Reset` with
  per-second and per-month values; main keeps the monthly figures. A `429`
  whose monthly remaining is 0 marks the quota exhausted until the reset
  time. A `429` from the per-second limit just retries once after the
  given wait.
- D. **Batch sizes**: web 20 (Brave's maximum, `offset` 0–9, so about 200
  results at most), images 60, videos 24 (a multiple of 3 for the grid).
  Each Load more is exactly one request.
- E. **Image size buckets**, from each result's width and height: Icon
  (longest side ≤ 256 px), Medium (257–1023 px), Large (≥ 1024 px). Type
  comes from the full image URL's extension (jpg/jpeg, png, gif, webp, svg);
  results with no known type show only under "Any type". Size and type
  filter loaded results in the page and cost no request; **time is sent to
  the API**, so changing it starts a new search.
- F. **Search history**: results pages are recorded in History like any
  page, titled "<query> — Search", so they can be found again.
- G. **E2E fixture.** E2E tests can't call the real API. When
  `!app.isPackaged` and `PORTALOGIA_TEST_SEARCH_FIXTURE` points at a folder
  of **hand-written** JSON responses (`tests/data/search/`, made-up data in
  Brave's shape, never recorded from the API), the provider reads from it
  instead of the network, and its quota headers can be scripted. A packaged
  build ignores the variable.

## Changes found while building (2026-12-10)

These override the assumptions above where they differ.

- **Pricing.** Brave's free tier is now a $5 monthly credit (about 1,000
  requests), and signing up requires a credit card. A monthly limit of `0` in
  the rate-limit headers means no request count is reported, so exhaustion is
  detected from `429 QUOTA_LIMITED` or `402 CREDIT_EXHAUSTED` /
  `USAGE_LIMIT_EXCEEDED`. It then lasts until the reset time given, or the start
  of the next UTC month.
- **Images have no time filter.** Brave's image endpoint has no `freshness`
  or `offset`, so there is no time filter on Images. Load more asks again with
  `count` 60 × (page + 1), up to 200, and keeps only the new tail.
- **Ctrl+Shift+L is shared.** In a note it stays the LaTeX shortcut; on a web
  tab it toggles URL / Search mode.
- **Fixtures.** The e2e spec writes its hand-written responses to a temp
  folder rather than `tests/data/search/`. Every e2e launch goes through
  `e2eEnv()` (`tests/e2e/fixtures.ts`), which points search at fixtures and
  drops `BRAVE_SEARCH_API_KEY`. Main never reads `.env` while a fixture is set,
  so no test can spend a real search.
- **No example env file.** The repository's permission rules block every
  `.env*` path, so the key setup is documented in `docs/user_guide.md` and
  `docs/architecture.md` instead of an example file.

---

## 1. Check the Brave API against its current docs

Brave changes its plans and parameters from time to time. Pin these down
before writing code, and correct Assumptions C–E if they differ.

- [ ] Confirm the endpoints and auth: `GET https://api.search.brave.com/res/v1/web/search`,
      `/images/search` and `/videos/search`, key in the
      `X-Subscription-Token` header, `Accept: application/json`.
- [ ] Confirm per-endpoint limits: the maximum `count` and `offset` for each,
      `safesearch=strict` support on all three, and whether `freshness`
      (`pd`/`pw`/`pm`/`py`) works on the **images** endpoint. If it doesn't,
      record that the image time filter is applied in the page from each
      result's age instead, and note it under the image filter item in
      section 8.
- [ ] Confirm the rate-limit header format (Assumption C) and the free
      tier's current monthly allowance and per-second limit.
- [ ] Confirm the fields used: web `results[].title` / `.url`; image
      `results[].thumbnail.src`, `.properties.url`, width and height,
      `.url` (source page), `.title`; video `results[].title`, `.url`,
      `.thumbnail.src`, from the documentation's schema. **Don't save real
      responses.** Write synthetic fixtures by hand under
      `tests/data/search/` (`web.json`, `web-page2.json`, `images.json`,
      `videos.json`, `empty.json`): the same field names and nesting, with
      made-up titles, `https://example.com/…` page URLs, and image and
      thumbnail URLs pointing at small images served by the e2e fixture
      server.
- [ ] Record the findings in `docs/architecture.md` under a new "Search
      results" section.

## 2. Shared types and the address-mode logic

- [ ] Create `src/shared/search.ts`: `SearchCategory = 'web' | 'images' | 'videos'`,
      `SearchTime = 'any' | 'day' | 'week' | 'month' | 'year'`, result types
      `WebResult { title, url }`, `ImageResult { title, thumbUrl, imageUrl, pageUrl, width, height, format }`,
      `VideoResult { title, url, thumbUrl }`, a `SearchBatch<T> { items, hasMore, nextOffset }`,
      `SearchQuota { remaining, limit, resetsAt, exhausted }`, and
      `searchPageUrl(query, category)` / `parseSearchPageUrl(url)` for
      `portalogia://search/?q=…&type=…`.
- [ ] Add `SEARCH_PAGE_ORIGIN = 'portalogia://search'` to
      `src/shared/constants.ts`, next to `HOME_URL` (~line 127). Keep
      `SEARCH_URL_TEMPLATE` (Google) as the fallback target.
- [ ] `src/shared/url.ts`: add
      `resolveAddressInput(input, mode, engine): { kind: 'url', url } | { kind: 'search', url } | { kind: 'reject' }`.
      `mode` is `'url' | 'search'`, `engine` is `'portalogia' | 'google'`.
      URL-like input always goes to the URL (`looksLikeUrl`, as now). Other
      text: URL mode → `reject`; Search mode → `searchPageUrl(text, 'web')`
      or the Google URL, by `engine`. Keep `normalizeUrlOrSearch` for its
      other callers (new tabs, `TabManager.ts` ~line 913).
- [ ] Check: `tests/unit/url.spec.ts` (or a new `addressInput.spec.ts`)
      covers each mode × engine combination, URL-like input in Search mode
      still opening the URL, `portalogia:` input, empty input, and
      `parseSearchPageUrl` rejecting an unknown `type` or missing `q`.

## 3. Main: the Brave provider, quota and key

- [ ] Create `src/main/search/SearchProvider.ts`: the interface
      `search(category, query, { offset, time }) → Promise<SearchBatch<…>>`
      plus `quota()`. Brave is the only implementation for now; SearXNG can
      be added later behind it.
- [ ] Create `src/main/search/BraveSearchProvider.ts`. Builds each request
      with `safesearch=strict` hard-coded (no parameter for it exists in
      the interface), the batch sizes from Assumption D, `freshness` from
      `SearchTime`, and a 10-second timeout. Uses Electron's `net.fetch` in
      main only. Validates every response with a zod schema and maps it to
      the `src/shared/search.ts` types, dropping any result whose URLs
      aren't `http:`/`https:`.
- [ ] Image results: work out `format` from `imageUrl`'s extension and
      keep width and height for the size buckets (Assumption E).
- [ ] Create `src/main/search/SearchQuotaStore.ts`, modelled on
      `PickedImageStore.ts`: keeps the monthly limit, remaining and reset time
      from the last response's headers (Assumption C) in
      `userData/search-quota.json`, validated on read. `exhausted` is true
      when remaining is 0 and the reset time hasn't passed. A timer (and a
      check at launch) clears it at the reset time and notifies listeners.
- [ ] Create `src/main/search/SearchKeyStore.ts` (Assumption B): `has()`,
      `set(key)`, `clear()`, and a main-only `get()`, encrypted through the
      `SecretCipher` built in `src/main/index.ts` (~line 189) into
      `userData/search-key.json`. Refuse to save if `safeStorage` isn't
      available rather than writing the key in plain text.
- [ ] `.env` key in dev (Assumption B): at startup, when `!app.isPackaged`,
      call `process.loadEnvFile(<repo root>/.env)` inside a `try` (a missing
      file is fine) and read `BRAVE_SEARCH_API_KEY`. `SearchKeyStore.get()`
      returns the saved key first, then this one. A packaged build never
      reads `.env`. Never log the key or include it in an error message.
      Confirm `.env` stays in `.gitignore` (line 7 today), and add a
      `.env.example` with `BRAVE_SEARCH_API_KEY=` and no value.
- [ ] Create `src/main/search/SearchService.ts`: owns the provider, the
      quota store and the key store. Errors come back as typed reasons
      (`no-key`, `bad-key`, `quota`, `rate-limited`, `network`,
      `bad-response`) for the page to show.
- [ ] **Per-tab results memory** (Decisions: RAM only): a
      `Map<tabId, LastResults>` in `SearchService`, where `LastResults`
      holds the query, time filter, and for each category opened, the
      loaded batches and `nextOffset`. Nothing else keeps results.
      - When a results page asks for a category whose query and time filter
        match the tab's `LastResults`, it gets the held batches with no
        request. Load more appends to them.
      - It's dropped when the tab searches something else (replaced), when
        `TabManager` sees the tab commit a navigation that isn't to that
        results page and isn't a Back/Forward entry of the same tab's
        history, when the tab closes, and on app quit.
      - Never serialised: not in `SessionStore`, `HistoryStore`, any
        `userData` file or logs.
- [ ] Test hook (Assumption G): when `!app.isPackaged` and
      `PORTALOGIA_TEST_SEARCH_FIXTURE` is set, `SearchService` uses a fixture
      provider that reads `tests/data/search/` and scripted quota headers.
- [ ] Construct `SearchService` in `src/main/index.ts` with the other stores
      (~lines 114–204) and pass it to `TabManager`.
- [ ] Check: `tests/unit/braveSearchProvider.spec.ts` with a fake fetch
      covers request building (always `safesearch=strict`, `count`,
      `offset`, `freshness`), mapping each endpoint's fixture, rejecting
      non-http URLs, a malformed response, 401 → `bad-key`, and both kinds
      of 429. `tests/unit/searchQuotaStore.spec.ts` covers header parsing,
      exhaustion, and clearing at reset with an injected clock.
      `tests/unit/searchService.spec.ts` covers: the same tab's results
      page asking again (Back, Reload) making no request; a different query
      replacing the held results; dropping on unrelated navigation and on
      tab close; one tab's results never being served to another tab; and
      the saved key taking precedence over the `.env` one.

## 4. Serving the results page safely

- [ ] Extend the `protocol.handle(PORTALOGIA_SCHEME, …)` handler in
      `src/main/index.ts` (~line 297): host `search` serves `search.html` for
      `/` and its built assets for `/assets/*` from `out/renderer` (packaged)
      or proxies them from `ELECTRON_RENDERER_URL` (dev) (Assumption A).
      Any other path is a 404. The response carries
      `buildSearchPageCsp(isDev)`.
- [ ] `src/shared/csp.ts`: add `buildSearchPageCsp`. No `connect-src` (all
      data comes over IPC), scripts only from self, and `img-src` allowing
      `https:` and `data:`, since thumbnails come from Brave's image proxy
      and the full-size image comes from its own site.
- [ ] Only the chrome may open a results page: in `TabManager`'s
      `will-navigate` / `will-frame-navigate` handling for browser tabs,
      refuse any navigation to `portalogia://search` that a page started
      (link, `location`, `window.open`), and in `setWindowOpenHandler` deny
      it too. Navigations from `TabManager.navigate` and from the results
      page's own Load more / category links (same origin) are allowed.
- [ ] Register `search` in `electron.vite.config.ts`'s renderer inputs (next
      to `trace`) and a `tabSearch` preload in its preload inputs.
- [ ] Create `src/preload/tabSearch.ts`, loaded with the other browser-tab
      preloads, which exposes `window.portalogiaSearch` **only when**
      `location.origin === 'portalogia://search'` (the way `tabHomeFluid.ts`
      checks `HOME_URL`). It carries: `fetch(category, query, offset, time)`,
      `quota()`, `hasKey()`, `setKey(key)`, `toggleBookmark(title, url)`,
      `bookmarkedUrls()`, `onBookmarksChanged(cb)`, `downloadImage(imageUrl, suggestedName)`,
      and `openUrl(url)`.
- [ ] Every one of those handlers in main checks
      `event.senderFrame.url` starts with `portalogia://search/` and that the
      frame is the top frame, so a site loaded in the same tab later can't
      call them. Payloads are validated with zod schemas in
      `src/shared/ipc-schemas.ts`, and channel names are added to
      `src/shared/ipc-contract.ts` (`SearchFetch`, `SearchQuota`,
      `SearchHasKey`, `SearchSetKey`, `SearchToggleBookmark`,
      `SearchBookmarks`, `SearchDownloadImage`, `SearchOpenUrl`).
- [ ] Check: a unit test for `buildSearchPageCsp`, and
      `tests/unit/searchIpc.spec.ts` showing each handler refuses a sender
      whose frame URL is an `https://` page or a subframe.

## 5. Image download

- [ ] In `SearchService` (or a small `src/main/search/imageDownload.ts`):
      `downloadImage(window, imageUrl, suggestedName)` shows
      `dialog.showSaveDialog` **every time** (default folder: the system
      Pictures folder, default name from the URL's file name or the result
      title plus the extension), then fetches the image with `net.fetch`,
      checks the response is `image/*`, caps it at 50 MB, and writes it.
      Only `http:`/`https:` URLs are accepted.
- [ ] A failed download (wrong type, too large, network) returns a reason
      the viewer shows ("Couldn't download this image").
- [ ] Check: a unit test with a fake fetch covers a non-image response being
      refused, the size cap, and a cancelled dialog writing nothing.

## 6. Address mode, the Google setting and the shortcut

- [ ] `src/shared/tab-state.ts`: add `addressMode: 'url' | 'search'` to
      `BrowserTabState`, starting `'url'` for every new tab (including ones
      restored from the session, so a launch always starts in URL mode). Add
      `searchEngine: 'portalogia' | 'google'` and
      `searchQuota: SearchQuota | null` to `BrowserState`, so the chrome can
      draw the toggle and the Google button.
- [ ] Persist the Google setting in `userData/search-settings.json` through a
      small `SearchSettingsStore.ts` (same pattern as `PickedImageStore`).
      Default `portalogia`.
- [ ] `TabManager`: `toggleAddressMode(tabId)` (a no-op while the quota is
      exhausted), `setSearchEngine(engine)`, and re-emit state when
      `SearchQuotaStore` changes. Route `TabsNavigate` through
      `resolveAddressInput` with the tab's mode and the engine; when the
      quota is exhausted, resolve as if mode were `search` with engine
      `google`, so the bar acts like a normal browser bar. A `reject`
      result navigates nowhere and returns a "not a URL" flag the chrome
      shows as the hint.
- [ ] IPC: `TabsToggleAddressMode` and `SearchSetEngine` (chrome only,
      checked with `isChromeSender` from `senderGuards.ts`), with preload
      entries in `src/preload/index.ts` and handlers in `useTabs.ts`.
- [ ] Shortcut inventory before binding: as of 2026-12-09 no
      `buildMenu.ts` accelerator uses Ctrl+Shift+L (Ctrl+L focuses the
      address bar). Also check `TabManager.handleWindowShortcut`
      (~line 7260), `textEditingChords.ts` and `toolShortcuts.ts` for an
      `'l'` case. Match on `input.code === 'KeyL'`.
- [ ] Route Ctrl+Shift+L in `handleWindowShortcut` (chrome and every page)
      to `toggleAddressMode(activeTabId)`. Add a "Toggle URL / Search" item
      to `buildMenu.ts` with `accelerator: 'CmdOrCtrl+Shift+L', registerAccelerator: false`,
      the way Trace Site is shown.
- [ ] Check: `tests/unit` covers `toggleAddressMode` being refused while the
      quota is exhausted and new tabs starting in URL mode.

## 7. The chrome: toggle and Google button

- [ ] Add a `SearchModeIcon` (two states: link for URL, magnifier for
      Search, same stroke and size as `ReloadIcon`) and a `GoogleIcon`
      (a plain "G" mark drawn in the app's own icon style, not Google's
      logo) to `src/renderer/components/icons/` and export them from the
      icons index.
- [ ] `AddressBar.tsx`: add `addressMode`, `modeToggleDisabled`,
      `quotaResetsAt` and `onToggleAddressMode` props. Render the toggle at
      the bar's **right end, after the Reload button** (~line 372), always
      visible (unlike Reload), with class
      `address-bar__mode hover-glow icon-hop chrome-tooltip`,
      `onMouseDown` `preventDefault` (as Reload does), `aria-pressed` for
      Search mode, and `data-tooltip`:
      - URL mode: `URL mode: type an address (${formatShortcut('Shift+L')} to search)`
      - Search mode: `Search mode (${formatShortcut('Shift+L')} for URLs)`
      - disabled: `Search quota used up. Resets <date>. Searches go to Google until then.`
- [ ] While in Search mode, the input's placeholder and `aria-label` say
      "Search…"; in URL mode, "Type a URL…". The suggestions dropdown
      (bookmarks and recent pages) works the same in both modes.
- [ ] The "not a URL" hint: when `TabsNavigate` reports a reject, keep the
      typed text, give the bar a short shake (respecting
      `prefers-reduced-motion`) and show
      `Not a URL. Press ${formatShortcut('Shift+L')} to search` below it,
      using the tooltip overlay, for about 3 seconds or until the next
      keystroke.
- [ ] `address-bar.css`: `.address-bar__mode` sizing and spacing matching
      `.address-bar__reload`, an active style for Search mode using the
      accent colour, a disabled style, and the shake keyframes.
- [ ] `PageActions.tsx`: add `searchEngine` and `onToggleSearchEngine`
      props and render the Google button **immediately left of the split
      button** (before the `{/* Split screen … */}` button, ~line 124, and
      after the swap-sides button when split), with class
      `page-actions__button hover-glow icon-hop chrome-tooltip`,
      `aria-pressed={searchEngine === 'google'}` and `data-tooltip`
      "Search with Google: on" / "Search with Google: off".
- [ ] `App.tsx`: pass the new props from the browser state, the same way
      `canTrace` is passed (~line 598).

## 8. The results page

- [ ] Create `src/renderer/search.html`, `src/renderer/search-main.tsx` and
      `src/renderer/components/SearchResults/` (`SearchResults.tsx`,
      `WebResults.tsx`, `ImageResults.tsx`, `ImageViewer.tsx`,
      `VideoResults.tsx`, `FilterBar.tsx`, `ConnectBrave.tsx`, `index.ts`),
      following `TraceViewer`'s structure. The page reads `q` and `type` from
      its own URL (`parseSearchPageUrl`).
- [ ] **Header**: the query as a heading and three category tabs, **Websites,
      Images, Videos**. Switching category updates `type` in the URL with
      `history.replaceState` and fetches that category only if it hasn't
      been loaded for this query (lazy, Decision). No AI overview, related
      searches or descriptions anywhere.
- [ ] **Connect form** (Assumption B): with no key, the page shows only the
      `ConnectBrave` form (a password field, Save, a link to Brave's API
      sign-up opened in a new tab through `openUrl`, and one line saying the
      free tier is limited each month). `bad-key` reopens it with
      "That key wasn't accepted".
- [ ] **Filter bar** (Websites and Videos): centred above the results,
      clearly labelled as a filter ("Filter these results"), not a search
      box. It matches title or URL, case-insensitive, on every keystroke,
      and never makes a request. Shows "Showing 12 of 40" while filtering.
- [ ] **Websites**: one row per result, no column headers: the title (link)
      on the first line, the **full URL** on the second in a smaller,
      muted monospace style (wrapping rather than truncating), and the
      bookmark star on the right, filled when `bookmarkedUrls()` contains
      the URL. Clicking the star calls `toggleBookmark` and updates
      straight away; the address bar star and the Bookmarks tab follow
      through `BookmarksController.pushToAll`. Clicking a row opens the URL
      in this tab; middle-click or Ctrl+click opens a new tab.
- [ ] **Images**: a justified grid like Google's (rows of equal height,
      widths from each image's aspect ratio), thumbnails only, no captions.
      Filters above the grid: **Time** (Any, Past day/week/month/year, sent
      to the API, Assumption E), **Size** (Any, Large, Medium, Icon) and
      **Type** (Any, JPG, PNG, GIF, WebP, SVG), the last two filtering
      loaded results in the page. A filter that hides everything shows
      "No loaded images match. Load more or change the filter."
- [ ] **Image viewer**: clicking a thumbnail dims the page and shows the
      full-size image centred (the thumbnail first, swapped for the full
      image once loaded; if the full image fails, the thumbnail stays and
      says so). Below it: the source page's URL, a **Visit page** button,
      and a **Download** button. **✕ in the top-right corner**, Escape, or a
      click on the dimmed area closes it. Left and right arrow keys step
      through loaded images. Focus is trapped while open.
- [ ] **Videos**: a grid **3 wide** (dropping to 2 then 1 in narrow
      windows). Each box: title above, a large 16:9 thumbnail, URL below.
      Clicking anywhere on the box opens the video's page in this tab.
- [ ] **Load more** at the bottom of each category: one request per click,
      appended to the list, with a spinner on the button while loading.
      Hidden when the provider says there's no more. The button's label
      shows the quota left when it's low ("Load more · 37 searches left
      this month").
- [ ] **Errors**: `quota` shows "This month's free searches are used up.
      Searching with Google until <date>" with an "Open in Google" button
      for this query. `network`, `rate-limited` and `bad-response` show a
      short message and Retry.
- [ ] **Page title** "<query> — Search" (Assumption F), so History and the
      tab show it.
- [ ] **Coming back** (Back, Forward, Reload): the page restores every batch
      it had loaded from the tab's results memory (section 3) and scrolls to
      the top. No request is made. If the memory was dropped, it fetches the
      first batch only.
- [ ] **No Brave branding or attribution** anywhere on the page or in the
      chrome (Decisions).
- [ ] Styles in `src/renderer/styles/components/search-results.css`
      (modular, per the `css-modular` skill), using `styles/tokens/`
      colours and sizes. Works in light and dark themes and with the accent
      colour. Keyboard-reachable: tabs, filters, rows, stars, thumbnails,
      Load more.

## 9. Docs

- [ ] `docs/privacy.md`: a "Search" section. In Search mode, your query
      goes to Brave's Search API from your computer; Google is used only
      when you turn the Google button on or the quota runs out. Thumbnails
      load from Brave's image proxy; opening an image in the viewer loads it
      from its own site. Results are held only in memory for each tab's last
      results page and are never saved. Add `search-key.json` (encrypted),
      `search-quota.json` and `search-settings.json` to the "stored on your
      computer" table.
- [ ] `docs/security.md`: the results page's threat model. Only the chrome
      can open `portalogia://search`; its IPC accepts only that top frame;
      the API key stays in main and is encrypted at rest (or, in dev only,
      read from `.env` when the app runs, never built into the bundle);
      safe search can't
      be turned off; responses are validated; downloads are type- and
      size-checked; the page's CSP has no network access except images.
- [ ] `docs/features.md`, `docs/user_guide.md` (URL vs Search mode,
      Ctrl+Shift+L, the Google button, getting a free Brave key, what
      happens when the quota runs out, Load more, image filters) and
      `docs/architecture.md` (provider interface, `SearchService`, the
      protocol-served page, the quota store).
- [ ] Update `Last Modified` headers on every touched file.

## 10. Verification

- [ ] A new tab, and the app after a restart, start in URL mode. The toggle
      sits at the address bar's right end, its tooltip names the mode and
      Ctrl+Shift+L, and Ctrl+Shift+L switches modes from the chrome and from
      a focused page. Ctrl+L still focuses the bar.
- [ ] In URL mode, `example.com` opens the site, and `react docs` opens
      nothing, keeps the text, and shows the "Not a URL" hint.
- [ ] In Search mode, `react docs` opens `portalogia://search/?q=react%20docs&type=web`
      in the same tab with 20 rows. `example.com` still opens the site. The
      tab stays in Search mode until toggled.
- [ ] With no key, the first search shows the Connect form. A wrong key
      shows "That key wasn't accepted". A saved key isn't visible in any
      file in plain text, or in any renderer's memory or DevTools.
- [ ] Website rows show title and full URL only (no logo, no description,
      no headers). The star reflects existing bookmarks, and toggling it
      updates the address bar star and the Bookmarks tab.
- [ ] Typing in the filter bar narrows the loaded rows by title or URL on
      each keystroke, and makes no request (request count unchanged).
- [ ] Load more appends the next 20 with exactly one request, and is
      hidden at the end of the results. Scrolling to the bottom never
      fetches anything by itself.
- [ ] Opening Images makes one request; going back to Websites makes none.
      Opening a result and pressing Back restores the results page,
      including batches from Load more, with no request. Searching
      something else, then the first query again, does make a request.
- [ ] After searching, nothing under `userData` contains any result title
      or URL (search the folder for one), and after a restart Back to an old
      results page fetches afresh.
- [ ] With `BRAVE_SEARCH_API_KEY` in `.env` and no saved key, searches work
      in dev with no Connect form, and the key doesn't appear anywhere in
      `out/` (search the built files for it).
- [ ] `tests/data/search/` holds only hand-written data (no real titles or
      URLs), and no Brave branding appears anywhere in the app.
- [ ] Every request carries `safesearch=strict`, and nothing in the UI,
      settings files or IPC can change it.
- [ ] Image size and type filters change what's shown without a request;
      the time filter starts a new image search.
- [ ] Clicking an image opens the centred viewer with its source URL; Visit
      page opens the source; Download shows a save dialog every time and
      writes the image; ✕, Escape and the backdrop close it.
- [ ] Videos show 3 across with title above, thumbnail and URL below;
      clicking one opens its page; the filter bar works as on Websites.
- [ ] The Google button is immediately left of the split button. When on,
      Search-mode text goes to google.com; the setting survives a restart.
- [ ] With the quota scripted to 0 (fixture, Assumption G): the toggle is
      disabled with the reset date in its tooltip, typed text goes to
      Google, and URLs still open. When the scripted reset time passes, the
      toggle comes back on.
- [ ] A web page that links to, redirects to, or `window.open`s
      `portalogia://search/?q=x` is refused, and no request is made.
- [ ] A web page calling every `window.portalogia*` API it can see gets no
      `portalogiaSearch`, and the search IPC channels refuse it.
- [ ] `tests/e2e/search-results.spec.ts` covers the toggle and shortcut,
      the URL-mode hint, a fixture search filling the rows, the filter bar,
      Load more, the image viewer opening and closing, the video grid, the
      Google button, and the quota fallback.
- [ ] `npm run typecheck`, `npm run lint`, `npm run test:unit` and
      `npm run test:e2e` all pass.
