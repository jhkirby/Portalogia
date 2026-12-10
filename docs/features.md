# Features

This is Portalogia's feature list. Features are grouped into areas (`F1`,
`F2`, ...), and each area holds its individual features (`F1.1`, `F1.2`, ...).
Every feature lists the tests that cover it. The test IDs are defined in
[testing_log.md](testing_log.md), and the reasoning behind the IDs is in
[testing_strategy.md](testing_strategy.md).

A feature marked **No automated test** works in the app but has no test yet.
Those rows are the coverage gaps.

## Summary

| Area | Features | With tests | Without tests |
| --- | --- | --- | --- |
| F1 Tabs | 10 | 8 | 2 |
| F2 Navigation and the address bar | 6 | 4 | 2 |
| F3 Workspaces | 8 | 7 | 1 |
| F4 Bookmarks | 4 | 3 | 1 |
| F5 History | 4 | 1 | 3 |
| F6 Find in page | 4 | 3 | 1 |
| F7 Ad blocking and tracking protection | 4 | 4 | 0 |
| F8 Annotation tools | 7 | 0 | 7 |
| F9 PDF viewer | 7 | 0 | 7 |
| F10 Markdown notes | 14 | 14 | 0 |
| F11 Terminal | 2 | 1 | 1 |
| F12 Window and chrome | 9 | 5 | 4 |
| F13 Page export | 2 | 0 | 2 |
| F14 Security and privacy controls | 6 | 2 | 4 |
| F15 Site tracing | 10 | 10 | 0 |
| **Total** | **97** | **62** | **35** |

---

## F1 Tabs

| ID | Feature | Tests |
| --- | --- | --- |
| F1.1 | **Open a new tab.** The "+" button opens a home tab and puts the cursor in the address bar. | E2E-TAB-01 |
| F1.2 | **Close a tab.** The × button or Ctrl+W closes the tab. Closing a workspace's last tab replaces it with a fresh home tab. Ctrl+W never closes the window, even when the sidebar has focus. | E2E-TAB-02, E2E-TAB-03, E2E-TAB-04, E2E-TAB-05, E2E-MSL-04 |
| F1.3 | **Switch tabs.** Click a tab, or use Ctrl+← / Ctrl+→. | E2E-MSL-02 |
| F1.4 | **Reorder tabs by dragging.** A live preview shows the new order while you drag, and a multi-selection moves together. | UT-PTO-01, UT-PTO-02, UT-PTO-03, UT-PTO-04, UT-PTO-05 |
| F1.5 | **Select several tabs.** Ctrl+click adds or removes one tab. Shift+click selects a range. A plain click ends the selection. | E2E-MSL-01, E2E-MSL-02, E2E-MSL-03, E2E-MSL-04, E2E-MSL-05, E2E-MSL-06 |
| F1.6 | **Tear a tab off into its own window.** Drag a tab out of the strip to open it in a new window that follows the cursor. Drop it on another window's tab strip or a workspace to move it there. A window's only tab moves the whole window. | E2E-TRO-01, E2E-TRO-02, E2E-TRO-03, E2E-TRO-04, E2E-TRO-05, E2E-TRO-06, E2E-TRO-07, E2E-MSL-06 |
| F1.7 | **Tab limit.** A workspace holds at most 8 tabs. The "+" button hides at the limit, and the main process refuses a ninth tab even if the button is bypassed. | E2E-LIM-01, E2E-LIM-02, E2E-LIM-03 |
| F1.8 | **Reopen a closed tab** (Ctrl+T or Ctrl+Shift+T). | No automated test |
| F1.9 | **Duplicate a tab** (Ctrl+Shift+D). | No automated test |
| F1.10 | **Tab search** (Ctrl+K). A modal lists every tab in every workspace, filters as you type, and jumps to the chosen tab, switching workspace if needed. | E2E-TSR-01, E2E-TSR-02, E2E-TSR-03, E2E-TSR-04, E2E-TSR-05, E2E-TSR-06 |

## F2 Navigation and the address bar

| ID | Feature | Tests |
| --- | --- | --- |
| F2.1 | **Address or search.** Text that looks like an address (a dotted domain, `localhost`, `portalogia:`) is opened, with `https://` added if needed. Anything else becomes a Google search. | UT-URL-01, UT-URL-02, UT-URL-03, UT-URL-04, UT-URL-05, UT-URL-06, UT-URL-07, UT-URL-08, UT-URL-09, UT-URL-10 |
| F2.2 | **Back, forward, reload, stop.** The tab title, address bar and back/forward buttons follow the page. | E2E-TAB-06 |
| F2.3 | **Page label.** When the address bar isn't focused, a bubble shows the bookmark name or the site's domain. The tab shows the same text. | UT-URL-14, UT-URL-15, UT-URL-16, E2E-BKM-03 |
| F2.4 | **Address suggestions.** Matching bookmarks and history appear in a dropdown while you type. | No automated test |
| F2.5 | **Home page** (`portalogia://home`). A blank new-tab page served by the app with no script. | E2E-LCH-01 |
| F2.6 | **Page zoom** (25%–200%) with Ctrl+=, Ctrl+-, Ctrl+0, Ctrl+wheel, or by typing a percentage. | No automated test |

## F3 Workspaces

| ID | Feature | Tests |
| --- | --- | --- |
| F3.1 | **Create and switch workspaces.** A new workspace opens with a fresh home tab, and each workspace shows only its own tabs. | E2E-WSP-01, E2E-WSP-02 |
| F3.2 | **Rename and edit a workspace.** Double-click to rename. The Edit Workspace popup (Ctrl+Shift+E) also sets its color and icon. | E2E-WSP-03 |
| F3.3 | **Remove a workspace.** Only possible while more than one exists. | E2E-WSP-04, E2E-LIM-04 |
| F3.4 | **Select several workspaces.** Ctrl+click and Shift+click, then Close Workspace (Ctrl+Alt+W) removes them all. | E2E-MSL-07, E2E-MSL-08 |
| F3.5 | **Move tabs between workspaces.** Drop a tab (or a selection) on a workspace pill, or on "New workspace" to make one around it. A full workspace refuses the drop. | E2E-MSL-05, E2E-LIM-03, E2E-TRO-02, E2E-TRO-03 |
| F3.6 | **Workspace limit.** At most 20 workspaces. The "New workspace" button hides at the limit. | E2E-LIM-04 |
| F3.7 | **Workspace images** (Ctrl+Shift+S). Save a workspace's tabs as a named snapshot, then reopen, rename or delete it later. | UT-WSI-01, UT-WSI-02, UT-WSI-03, UT-WSI-04, UT-WSI-05 |
| F3.8 | **Workspaces shared across windows.** Every window sees the same workspaces and tabs. "Open Tab in New Window" (Ctrl+Shift+O) opens a linked copy of the active tab in a new window. | No automated test |

## F4 Bookmarks

| ID | Feature | Tests |
| --- | --- | --- |
| F4.1 | **Bookmark a page.** The star (or Ctrl+B) opens a popup to name and save it. Pressing it on a saved page removes the bookmark at once. | E2E-BKM-01 |
| F4.2 | **The blank home page can't be bookmarked.** | E2E-BKM-02 |
| F4.3 | **Bookmark names in the chrome.** A saved page shows its bookmark name on its tab and in the address bar bubble. | E2E-BKM-03 |
| F4.4 | **Bookmark PDFs and notes**, and reopen them from the address bar suggestions. | No automated test |

## F5 History

| ID | Feature | Tests |
| --- | --- | --- |
| F5.1 | **Record history.** Pages, PDFs and notes are recorded with title and time, capped at 50,000 entries. | No automated test |
| F5.2 | **History tab** (Ctrl+Shift+H). Lists entries, filters by search text, and deletes or copies single entries. | No automated test |
| F5.3 | **Clear history by time range.** Choose hours, days, weeks, months or all time. Months are calendar months. | UT-HIS-01, UT-HIS-02, UT-HIS-03 |
| F5.4 | **Reopen a PDF or note from history.** Only paths already in history are accepted. | No automated test |

## F6 Find in page

| ID | Feature | Tests |
| --- | --- | --- |
| F6.1 | **Search options.** Match Case, Whole Word and Regular Expression. Plain text is always matched literally, and a broken regex is reported, not thrown. | UT-FND-01, UT-FND-02, UT-FND-03, UT-FND-04, UT-FND-05, UT-FND-06, UT-FND-07, UT-FND-08, UT-FND-09, UT-FND-10 |
| F6.2 | **Match counting.** Matches never overlap, empty matches can't hang the search, results stop at a cap, and Unicode works. | UT-FND-11, UT-FND-12, UT-FND-13, UT-FND-14, UT-FND-15, UT-FND-16 |
| F6.3 | **Step through matches.** Enter and Shift+Enter loop past either end, and typing a match number jumps to it. | UT-FND-17, UT-FND-18, UT-FND-19, UT-FND-20, UT-FND-21, UT-FND-22, UT-FND-23, UT-FND-24, UT-FND-25 |
| F6.4 | **One find bar for every tab kind.** The same bar (Ctrl+F) searches web pages, PDFs, notes and terminals. | No automated test |

## F7 Ad blocking and tracking protection

| ID | Feature | Tests |
| --- | --- | --- |
| F7.1 | **Ad and tracker blocking.** Uses Ghostery's filter lists, is on by default, and can be turned off app-wide from the View menu. | UT-ADB-06 |
| F7.2 | **Allow a site.** The shield button (Ctrl+Shift+B) allows ads on one site, including its subdomains but not its sibling sites. | UT-ADB-07 |
| F7.3 | **Strip tracking parameters** (such as `utm_*` and `fbclid`) from links, leaving other parameters alone. | UT-ADB-01, UT-ADB-02, UT-ADB-03, UT-ADB-04, UT-ADB-05 |
| F7.4 | **Remember ad-blocker settings** across restarts. A corrupt settings file falls back to safe defaults. | UT-ADB-06, UT-ADB-08, UT-ADB-09 |

## F8 Annotation tools

These work on web pages, and the PDF viewer and Markdown notes provide their
own versions. Marks are saved by the app, never written into the page or file.

| ID | Feature | Tests |
| --- | --- | --- |
| F8.1 | **Highlighter** (Ctrl+J). Highlights selected text in the accent color. | No automated test |
| F8.2 | **Pen** (Ctrl+P). Draws freehand over the page. | No automated test |
| F8.3 | **Comments** (Ctrl+M). Pins a note at a spot on the page. | No automated test |
| F8.4 | **Text boxes** (Ctrl+E). Places text with a chosen size and alignment. | No automated test |
| F8.5 | **Laser pointer** (Ctrl+I). Shows a trailing pointer for presenting. Nothing is saved. | No automated test |
| F8.6 | **Revert annotations** (Ctrl+Shift+R). Removes a page's marks. | No automated test |
| F8.7 | **Undo and redo** for marks, with Ctrl+Z and Ctrl+Y. | No automated test |

## F9 PDF viewer

| ID | Feature | Tests |
| --- | --- | --- |
| F9.1 | **Open a PDF** (Ctrl+Shift+P for a viewer tab, Ctrl+O to pick a file) and close it (Ctrl+Shift+C). | No automated test |
| F9.2 | **Go to a page.** Type a page number, with the page count shown next to it. | No automated test |
| F9.3 | **Pointer modes.** Pan drags the document. Select picks text and lets you click links. | No automated test |
| F9.4 | **Mark up a PDF** with the pen, highlighter, comments and text boxes. Marks are stored apart from the file. | No automated test |
| F9.5 | **Crop** (Ctrl+Shift+X). Draw crop boxes on pages. | No automated test |
| F9.6 | **Export a copy** with crops, drawings, text boxes and highlights burned in. | No automated test |
| F9.7 | **Rename** the open PDF from the toolbar. | No automated test |

## F10 Markdown notes

| ID | Feature | Tests |
| --- | --- | --- |
| F10.1 | **Wiki links.** `[[Note]]`, `[[Note\|alias]]`, `[[Note#Heading]]` and embedded images `![[pic.png\|300]]`. Markup in a link name can't escape. | UT-MD-01, UT-MD-02, UT-MD-03, UT-MD-04, UT-MD-05, UT-MD-06 |
| F10.2 | **Math.** Inline `$…$` and display `$$…$$` LaTeX via KaTeX. Dollar amounts and code spans are left alone. | UT-MD-07, UT-MD-08, UT-MD-09 |
| F10.3 | **Rich rendering.** `==highlights==`, callouts, task lists and syntax-highlighted code blocks, numbered in reading order. | UT-MD-10, UT-MD-11, UT-MD-12, UT-MD-13 |
| F10.4 | **Toggle task checkboxes** in view mode, which writes the change back to the note. | UT-MD-20, UT-MD-21 |
| F10.5 | **Editor formatting.** Bold, italic, LaTeX block and link commands toggle cleanly. | UT-MDF-01, UT-MDF-02, UT-MDF-03, UT-MDF-04, UT-MDF-05, UT-MDF-06, UT-MDF-07, UT-MDF-08, UT-MDF-09, UT-MDF-10, UT-MDF-11, UT-MDF-12 |
| F10.6 | **Vault links and backlinks.** Wiki links find notes anywhere in the vault, ignoring case and extension. Relative links resolve against the note. The side panel lists backlinks. | UT-MDM-01, UT-MDM-02, UT-MDM-03, UT-MDM-04, UT-MDM-05 |
| F10.7 | **Images.** Local images are read only if they are pictures. A web image loads only when clicked, over https only, without cookies, and size-capped. | UT-MDM-06, UT-MDM-07, UT-MDM-08, UT-MDM-09, UT-MDM-10 |
| F10.8 | **Note files.** Create, rename, save and follow links with Back/Forward. Saves keep the file's line endings and refuse stale edits. Names are made safe for the file system. Changes made outside the app are noticed. | UT-MD-19, UT-MDM-11, UT-MDM-12, UT-MDM-13, UT-MDM-14, UT-MDM-15, UT-MDM-16 |
| F10.9 | **Run code blocks** (JavaScript, Python, shell, PowerShell, Ruby, Go and more) after a consent prompt. Shows output and exit code, and stops runaway scripts. | UT-MDM-17, UT-MDM-18, UT-MDM-19, UT-MDM-20 |
| F10.10 | **LaTeX autocomplete** inside `$…$`, skipping code and escaped dollars, with common commands first. | UT-MDM-21, UT-MDM-22 |
| F10.11 | **Export a note** as PDF, Markdown or plain text. | UT-MD-14, UT-MD-15, UT-MD-16, UT-MD-17, UT-MD-18 |
| F10.12 | **Formatted editing.** Edit + Formatted edits the note as a document (ProseMirror): no Markdown markers, no highlighted caret line, and nothing typed turns into formatting. Blocks that weren't edited are written back byte for byte; edited ones keep the note's own style. | UT-MDRT (markdownRoundTrip.spec.ts), E2E-MDE-01, E2E-MDE-02 |
| F10.13 | **Block tools.** Heading (H1–H6 picker), bulleted, numbered and check lists, callouts (type picker), divider, code block, LaTeX block, table, picture and raw HTML, from the Tools sidebar, the Format menu, the right-click menu and Google Docs–style shortcuts. Each also works on raw text. | UT-MDFT (markdownFormattedTools.spec.ts), E2E-MDE-02, E2E-MDE-03 |
| F10.14 | **Element controls.** A heading's size bar; a link's edit popup (web address or note, heading, alias); a table's row, column, alignment and delete bar with drag-selected cells in the accent colour; a callout's type, title and fold; a formula's or HTML block's source box with live preview; a picture's drag-to-resize, change and remove. Pictures picked from anywhere on disk are linked relative to the note and allowed to load. | UT-MDFT, E2E-MDE-03 |

> F10.11's tests cover the plain-text conversion only. The PDF and `.md`
> exports have no test.

## F11 Terminal

| ID | Feature | Tests |
| --- | --- | --- |
| F11.1 | **Terminal tab** (Ctrl+>). Runs a real shell: Git Bash, then WSL, then PowerShell on Windows, or `$SHELL` elsewhere. | E2E-TRM-01 |
| F11.2 | **Terminal keeps running across windows.** A terminal tab can be moved or torn off without killing its shell. | No automated test |

## F12 Window and chrome

| ID | Feature | Tests |
| --- | --- | --- |
| F12.1 | **Frameless window with a Chrome-style title bar.** Any empty part of the tab row moves the window; the tabs and window buttons still take clicks. | E2E-TDR-01, E2E-TDR-02 |
| F12.2 | **Snap zones.** Dragging the window to an edge snaps it to a half, a corner or maximized, on whichever display the cursor is on (the OS's own snapping). | No automated test |
| F12.3 | **Focus Mode** (Ctrl+Shift+F). Hides the sidebar, tab row and toolbar so only the page, PDF or note fills the window. The window keeps its size (not OS fullscreen), so it works in a half-screen window and the taskbar stays. | E2E-FOC-01 |
| F12.4 | **Collapsible sidebar** (Ctrl+L). | No automated test |
| F12.5 | **Light and dark themes** (Ctrl+D) and a custom **accent color**. | No automated test |
| F12.6 | **Launch.** Opens one window with one home tab and one workspace. | E2E-LCH-01 |
| F12.7 | **Session restore.** Open tabs and workspaces come back after a restart. | No automated test |
| F12.8 | **Instant new windows.** A hidden spare window is kept ready so torn-off tabs appear at once, and shortcuts still act on the visible window. | E2E-TRO-05, E2E-MSL-09 |
| F12.9 | **Split view.** Two tabs side by side, with a chip to exit. The main process supports it, but nothing in the interface starts it yet. | No automated test |
| F12.10 | **Titlebar status.** Beside the clock, a live Wi-Fi signal icon, the battery icon and percentage (hidden on a computer without one), and the outside temperature in whole degrees Fahrenheit (location from the IP address via ipapi.co or ipwho.is, weather from Open-Meteo), since the window may cover the taskbar. | UT-SYS-01 to UT-SYS-13 |

## F13 Page export

| ID | Feature | Tests |
| --- | --- | --- |
| F13.1 | **Export a page to PDF** (File > Export Page to PDF…). | No automated test |
| F13.2 | **Save a page's documents.** Saves the HTML plus its stylesheets and scripts to a folder, so it opens offline. | No automated test |

## F14 Security and privacy controls

These are features in their own right, not just implementation details.
[security.md](security.md) explains each one.

| ID | Feature | Tests |
| --- | --- | --- |
| F14.1 | **Scheme allowlist.** Only `http`, `https`, `about` and `portalogia` URLs can be opened. `file:` and `javascript:` are refused. | UT-URL-11, UT-URL-12, UT-URL-13 |
| F14.2 | **Site permissions denied.** Camera, microphone, location, notifications and the rest are refused. Only full-screen is granted, to web pages. | No automated test |
| F14.3 | **Code-run consent.** Each code block asks before it first runs, and trust lasts until the app restarts. Changing the code asks again. | No automated test |
| F14.4 | **Untrusted files are validated.** Every settings and data file is checked on read, and a corrupt one is ignored rather than crashing. | UT-ADB-09, UT-WSI-05 |
| F14.5 | **Private annotations.** Comment and text-box text sits in a closed shadow root that the page's scripts can't read. | No automated test |
| F14.6 | **No telemetry.** Nothing is sent to the developer. See [privacy.md](privacy.md). | No automated test |

## F15 Site tracing

A Trace button beside Reload lays a trace view over a web page: the path from this computer to one of the hosts the
page loaded from, and how its document was fetched. See [security.md](security.md) (T17, T18) and
[privacy.md](privacy.md) for its limits.

| ID | Feature | Tests |
| --- | --- | --- |
| F15.1 | **Trace in the Tools sidebar, and shortcut.** Under Home in the Page section, enabled on an http(s) page once it has finished loading (not the home page, a new tab, `file://` or the error page). Tooltip "Trace site (Ctrl+Alt+T)"; Ctrl+Alt+T and View > Trace Site toggle it. The page tools are locked while it's open. Reload stays hidden while a page loads. | E2E-TRC-01, E2E-TRC-04 |
| F15.2 | **Trace view over the page.** Covers the page area only, follows resizes and split screen, and the ✕ in its top-right corner or Escape goes back to the untouched page. Navigating or closing the tab closes it. | E2E-TRC-02, E2E-TRC-04, E2E-TRC-05 |
| F15.3 | **Host picker.** Lists the hosts the page loaded from, its own first, with address and request count, in a list that scrolls on its own and is headed with its count. Picking a host traces it; hovering one shows buttons to open its site (always https, never a local-network device) or copy its link. | UT-SRL-01, UT-SRL-02, UT-SRL-04, UT-SRL-05, UT-SRL-06, UT-SRL-07, UT-SRL-08, UT-HLK-01, UT-HLK-02, UT-HLK-03, UT-HLK-04, E2E-TRC-02 |
| F15.4 | **Traceroute table and network graph.** Hops stream in as Windows' `tracert` reports them: round trips, lost probes, silent hops dashed, private hops labelled. Cancel stops it. | UT-TRP-01, UT-TRP-02, UT-TRP-03, UT-TRP-04, UT-TRP-05, UT-TRP-06, UT-TRP-07, UT-TRR-01, UT-TRR-02, UT-TRR-06, UT-TRR-08, UT-TRR-09, E2E-TRC-02 |
| F15.5 | **Country and network estimates, offline.** From bundled DB-IP Lite databases (country-level only). | UT-GEO-01, UT-GEO-02, UT-GEO-03, UT-GEO-04, UT-GEO-05, UT-GEO-06, UT-GEO-07, UT-SRL-02, E2E-TRC-02 |
| F15.6 | *(Removed: the map of the path's countries.)* | — |
| F15.7 | *(Removed: the HTTP tab, with the document's redirects and timings. The view shows only the network trace.)* | — |
| F15.8 | **Export.** While the trace view is up, the Tools sidebar's Export lists only the trace's PDF report, Copy CSV and JSON. | UT-TEX-01, UT-TEX-02, UT-TEX-03, UT-TEX-07 |
| F15.9 | **Probe safety.** Only public addresses are traced, by checked IP; one trace at a time, 30 hops, 30 s cooldown per host, 90 s hard stop. | UT-ADR-01, UT-ADR-02, UT-ADR-03, UT-ADR-04, UT-ADR-05, UT-ADR-06, UT-ADR-07, UT-TRR-01, UT-TRR-03, UT-TRR-04, UT-TRR-05, UT-TRR-06, UT-TRR-07, UT-TRR-10, UT-GEO-02, E2E-TRC-03 |
| F15.10 | **Nothing saved.** Opening the view is the request to trace (no separate prompt); traces stay in memory and nothing about them is written to disk. | UT-SRL-07, E2E-TRC-02, E2E-TRC-05 |

## F16 Search results

Portalogia's own results page (`portalogia://search`) in place of Google's, from the Brave Search API with the user's
own key. See [security.md](security.md) (T19–T21) and [privacy.md](privacy.md).

| ID | Feature | Test files |
| --- | --- | --- |
| F16.1 | **URL / Search toggle.** A button at the right of the address bar switches the tab between URL mode (the default for every new tab and launch) and Search mode; Ctrl+Shift+L on a web tab and View > Toggle URL / Search do the same (in a note Ctrl+Shift+L stays LaTeX). In URL mode, text that isn't an address goes nowhere and a hint says how to search. | `search.spec`, `search-results.spec (e2e)` |
| F16.2 | **Results page in the tab.** Websites, Images and Videos tabs; each loads only when first opened. Back, Forward and Reload work, and a tab's last results are kept in RAM so coming back makes no new request. | `searchService.spec`, `search-results.spec (e2e)` |
| F16.3 | **Website rows.** Title, full address and a bookmark star per row, no columns. A filter bar narrows loaded results by title or address. | `search.spec`, `search-results.spec (e2e)` |
| F16.4 | **Images.** A justified thumbnail grid with size and type filters; clicking one opens a centred viewer (✕, Escape, ← →, Visit page, Download with a save dialog). Brave can't filter images by time, so there is no time filter for images. | `search.spec`, `searchService.spec`, `search-results.spec (e2e)` |
| F16.5 | **Videos.** Boxes three to a row: title, thumbnail, address. | `search-results.spec (e2e)` |
| F16.6 | **Load more, never infinite scroll.** Each press is one new request (20 websites, 24 videos, 60 more images); the time filter (websites, videos) is a new search. | `braveSearchProvider.spec`, `searchService.spec`, `search-results.spec (e2e)` |
| F16.7 | **Safe search always strict,** with no way to turn it off. | `braveSearchProvider.spec`, `search-results.spec (e2e)` |
| F16.8 | **Search with Google.** A button left of split screen sends Search mode to Google while it's on. | `search.spec` |
| F16.9 | **Quota used up.** Searches fall back to Google and the toggle is locked until the quota resets. | `braveSearchProvider.spec`, `searchService.spec`, `search-results.spec (e2e)` |
| F16.10 | **Key.** Set on the results page's Connect form (encrypted with `safeStorage`) or, in development, `BRAVE_SEARCH_API_KEY` in `.env`. | `searchService.spec` |
| F16.11 | **Channel lock-down.** Only the results page's top frame can use the search channels. | `search.spec`, `search-results.spec (e2e)` |
