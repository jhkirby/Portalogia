// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

/**
 * Height, in CSS pixels, of the browser chrome (titlebar row + toolbar) at
 * the top of the window. The titlebar row doubles as the frameless
 * window's drag region and its tab strip (see MainWindow.ts's
 * `frame: false` and `.titlebar` in app.css) — the main process uses this
 * constant to position each tab's WebContentsView below the chrome; the
 * renderer uses it to reserve space so the chrome never overlaps the
 * native tab content.
 *
 * Kept as a fixed constant rather than measured at runtime (e.g. via
 * ResizeObserver + IPC) to keep the first version simple — revisit if the
 * chrome ever needs a variable height beyond the two fixed states below.
 */
export const CHROME_HEIGHT_PX = 92;

/**
 * Chrome height while Focus Mode is on: 0 — the titlebar row and toolbar
 * both slide fully out of view (see `.app--focus-mode` in app.css), so
 * the page has the whole window to itself with no chrome reserved at all
 * (the window keeps its own size; `setFocusMode` in TabManager.ts).
 * Must equal `--size-chrome-height-focused` in `sizes.css`, the same way
 * `CHROME_HEIGHT_PX` must equal `--size-chrome-height`.
 */
export const CHROME_HEIGHT_FOCUSED_PX = 0;

/**
 * The frame every tab's content sits in — the rounded, bordered box a tab's content sits in, as the History table does: inset this far
 * from the sides (X) and from the top and the stat bar (Y), with a border this
 * wide and corners this round. Main places a web page's view inside it (the
 * chrome draws the border around the view); a note, PDF, terminal or History
 * page draws its own. Must equal the `--size-content-frame-*` tokens in
 * `sizes.css`.
 */
export const CONTENT_FRAME_INSET_X_PX = 20;
export const CONTENT_FRAME_INSET_Y_PX = 12;
export const CONTENT_FRAME_BORDER_PX = 1;
export const CONTENT_FRAME_RADIUS_PX = 6;

/** How long a light/dark switch takes to fade in, in ms: the window's snapshot (`ThemeCrossfade`) and the metal behind the tabs (`MetalFluid`). */
export const THEME_FADE_MS = 600;

/**
 * Height, in CSS pixels, of the stat bar along the bottom of a web page's tab
 * (`WebStatusBar`), which the chrome draws below the page: main leaves this
 * much of the window's bottom free for it. Must equal `--size-status-bar-height`
 * in `sizes.css`. Not reserved in Focus Mode, or for a note or PDF, which draw
 * their own bars inside their pages.
 */
export const STATUS_BAR_HEIGHT_PX = 26;

/**
 * Width, in CSS pixels, of the workspace sidebar on the left edge of the
 * window. The main process uses this to shift each tab's WebContentsView
 * right by this much (and shrink its width to match) so it never sits
 * underneath the sidebar — must equal `--size-sidebar-width` in
 * `sizes.css`, the same relationship `CHROME_HEIGHT_PX` has with
 * `--size-chrome-height`. Collapses to `SIDEBAR_COLLAPSED_WIDTH_PX` when
 * toggled off (Ctrl+L), or fully to 0 in Focus Mode, alongside the tab row.
 */
export const SIDEBAR_WIDTH_PX = 180;

/**
 * Width, in CSS pixels, the sidebar collapses to when toggled off (Ctrl+L)
 * — not all the way to 0: kept as a narrow icon rail (workspace dots stay
 * visible *and* clickable, and so does `WorkspaceBar`'s own
 * `.sidebar__toggle` button at the top) instead of disappearing outright, which the main
 * process makes room for by shifting the tab's own native content right by
 * exactly this much (`TabManager.targetLeftInset`) whenever the sidebar is
 * off but Focus Mode isn't on. That native content is a separate compositor
 * surface layered above this chrome, immune to CSS z-index — which is why
 * every chrome tooltip is drawn by `TooltipOverlay` (a second native view
 * stacked *above* the tab's own, same idea as `SuggestionsOverlay`), so
 * the rail's tooltips show beside it in full — see `installChromeTooltips`.
 * Must equal `--size-sidebar-collapsed-width` in
 * `sizes.css`, the same relationship `SIDEBAR_WIDTH_PX` has with
 * `--size-sidebar-width`. Focus Mode collapses all the way to 0 instead —
 * full immersion, no lingering rail — which is why this is a separate
 * constant from that 0 rather than the sidebar's only "off" state.
 */
export const SIDEBAR_COLLAPSED_WIDTH_PX = 40;

/**
 * Width, in CSS pixels, of the Tools sidebar on the window's right edge (`ToolsBar`): the page tools, each with its
 * name. The main process narrows each tab's view by this much so it never sits under the sidebar, the way
 * `SIDEBAR_WIDTH_PX` clears the workspaces on the left. Hidden, it keeps a rail of just the tools' icons,
 * `SIDEBAR_COLLAPSED_WIDTH_PX` wide like the left one's; in Focus Mode it goes entirely. Must equal
 * `--size-tools-sidebar-width` in `sizes.css`.
 */
export const TOOLS_SIDEBAR_WIDTH_PX = 180;

/**
 * How long the sidebar's show/hide slide takes, in milliseconds, when
 * toggled via `toggleSidebar` (Ctrl+L) — and also how long the chrome's
 * slide-away takes when Focus Mode (Ctrl+Shift+F) toggles, since both
 * reuse the same `animateBoundsInset` in TabManager.ts. Must equal
 * `--size-sidebar-toggle-duration` in `sizes.css` — the main process
 * animates the native tab content's bounds over exactly this long so it
 * moves in step with the sidebar's/chrome's own CSS transitions rather
 * than snapping ahead of or behind them.
 */
export const SIDEBAR_TOGGLE_DURATION_MS = 220;

/**
 * How long split screen takes to come apart into its two sides, or back together, in milliseconds. Main animates the
 * views' bounds (`TabManager.animateSplit`) and the chrome its frames (`.tab-content__frame--split-*`, app.css)
 * over exactly this long, with the same ease-out.
 */
export const SPLIT_ANIMATION_MS = 320;

/** Internal scheme serving Portalogia's own pages (currently just the home page). */
export const PORTALOGIA_SCHEME = 'portalogia';

/**
 * The scheme a web page opened from the computer is served under (SEC-003): `portalogia-local://<random id>/page.html`.
 * Each opened page gets an origin of its own that reaches only its own folder, never the rest of the computer, as a
 * `file:` page's would.
 */
export const LOCAL_PAGE_SCHEME = 'portalogia-local';

/**
 * Scheme of the app's own pages (`portalogia-app://app/index.html`, …) in a built app: one fixed origin for the window,
 * the tab pages and the overlays, reaching the built pages and nothing else (`main/protocol/appPages.ts`).
 */
export const APP_PAGE_SCHEME = 'portalogia-app';

/** The one host of `APP_PAGE_SCHEME`, so every app page shares an origin. */
export const APP_PAGE_HOST = 'app';

/**
 * The browser's home page and every new tab's starting page — a local page
 * we control rather than a real site, so a fresh window or tab never
 * silently sends anything to a third party before the user has typed
 * anything. Normalized with a trailing slash to match how the WHATWG URL
 * parser renders a path-less "standard" scheme, so equality checks against
 * a navigated tab's reported URL (e.g. "is this tab on the home page?")
 * don't have to special-case the slash.
 */
export const HOME_URL = 'portalogia://home/';

/** Default page loaded into a freshly created tab. */
export const DEFAULT_TAB_URL = HOME_URL;

/** Template used to build a web search URL from free-text address bar input. */
export const SEARCH_URL_TEMPLATE = 'https://www.google.com/search?q=';

/** Id and name of the workspace every window starts with. */
export const DEFAULT_WORKSPACE_ID = 'default';
export const DEFAULT_WORKSPACE_NAME = 'Home';

/**
 * Height, in CSS pixels, of one row in the address bar's bookmark
 * suggestions dropdown — the main process uses this (with
 * `ADDRESS_SUGGESTIONS_PADDING_PX`) to size the dropdown's own dedicated
 * `WebContentsView` to exactly its visible content, no more and no less
 * (see `SuggestionsOverlay`). Must equal `.address-bar__suggestion`'s
 * `height` in `suggestions-overlay.css`, the same relationship
 * `CHROME_HEIGHT_PX` has with `--size-chrome-height`.
 */
export const ADDRESS_SUGGESTION_ROW_HEIGHT_PX = 32;

/**
 * Padding, in CSS pixels, above and below the suggestion rows inside the
 * dropdown — must equal `--size-spacing-xs` in `sizes.css`, the value
 * `.address-bar__suggestions`'s own `padding` in `suggestions-overlay.css`
 * resolves to. See `ADDRESS_SUGGESTION_ROW_HEIGHT_PX`.
 */
export const ADDRESS_SUGGESTIONS_PADDING_PX = 4;

/**
 * The suggestions dropdown's border width, in CSS pixels, on each side: the
 * view is sized to hold it too. Must match `.address-bar__suggestions`'s
 * `border` in `suggestions-overlay.css`.
 */
export const ADDRESS_SUGGESTIONS_BORDER_PX = 1;

/**
 * The most rows the suggestions dropdown shows at once; past this many it
 * keeps that height and scrolls (`suggestions-overlay.css`).
 */
export const ADDRESS_SUGGESTIONS_MAX_ROWS = 10;

/**
 * The most matches a search bar's dropdown lists (the address bar's, the PDF
 * and note search's): bookmarks first, then the history, newest first. Enough
 * to scroll back through the history, few enough to stay quick.
 */
export const SEARCH_SUGGESTIONS_LIMIT = 500;

/**
 * A tab's own zoom range and default, as a whole percent — shared by main
 * (`TabManager.setZoom`/`clampZoomPercent`, the actual enforcement point)
 * and the renderer (`ZoomPercentInput`, which restricts what a person can
 * even type to this same range) so the two can't quietly drift apart.
 */
export const ZOOM_PERCENT_MIN = 50;
export const ZOOM_PERCENT_MAX = 200;
export const ZOOM_PERCENT_DEFAULT = 100;
/** How many percentage points zoom in/out (buttons, Ctrl+=/-, menu) move per press. */
export const ZOOM_PERCENT_STEP = 10;
/** How far one Ctrl+mouse-wheel tick moves a tab's zoom, in percentage points — applies to browser, terminal and PDF tabs alike. */
export const ZOOM_PERCENT_WHEEL_STEP = 5;
/** How far one Ctrl+Shift+mouse-wheel tick moves it: the coarse step, for getting somewhere fast. */
export const ZOOM_PERCENT_WHEEL_STEP_COARSE = 10;

/**
 * Font size, in CSS pixels, `TooltipOverlay`'s own page renders its text
 * at — must equal `--size-font-sm` in `sizes.css`. The chrome measures a
 * tooltip's text at this same size (`measureTooltipTextWidth`) *before*
 * ever mounting the overlay's view, so the two have to stay in lockstep or
 * the measured width silently stops matching what actually gets rendered.
 */
export const TOOLTIP_OVERLAY_FONT_PX = 12;

/**
 * Horizontal padding, in CSS pixels, inside `TooltipOverlay`'s own box on
 * each side — must equal `--size-spacing-sm` in `sizes.css` and
 * `tooltip-overlay.css`'s own `padding`. See `TOOLTIP_OVERLAY_FONT_PX` for
 * why this has to be kept in sync rather than read from the CSS directly.
 */
export const TOOLTIP_OVERLAY_PADDING_X_PX = 8;

/**
 * Vertical padding, in CSS pixels, inside `TooltipOverlay`'s own box on
 * each side — must equal `--size-spacing-xs` in `sizes.css` and
 * `tooltip-overlay.css`'s own `padding`.
 */
export const TOOLTIP_OVERLAY_PADDING_Y_PX = 4;

/**
 * Line height, in CSS pixels, `TooltipOverlay`'s own page renders its
 * (always single-line) text at — must equal `tooltip-overlay.css`'s own
 * `line-height`. Fixed rather than left to the font's natural leading so
 * the chrome can compute the overlay's exact height up front
 * (`TOOLTIP_OVERLAY_PADDING_Y_PX * 2 + this`) the same way it computes the
 * width, with nothing left for the overlay's own page to measure and
 * report back.
 */
export const TOOLTIP_OVERLAY_LINE_HEIGHT_PX = 16;

/**
 * Width, in CSS pixels, of the accent border around `TooltipOverlay`'s box — must equal `tooltip-overlay.css`'s own
 * `border`. Counted into the box the chrome measures (`computeTooltipOverlayRect`), so the text keeps all its room.
 */
export const TOOLTIP_OVERLAY_BORDER_PX = 1;

/**
 * Gap, in CSS pixels, between `TooltipOverlay`'s own box and the element
 * it's anchored above — must equal tooltip.css's plain `::after` tooltip's
 * own `margin-bottom`, the same visual relationship this overlay is
 * standing in for.
 */
export const TOOLTIP_OVERLAY_GAP_PX = 6;

/**
 * Width/height, in CSS pixels, of `ColorPicker`'s dropdown — the hue
 * ring, saturation/value square, recent-color swatches, and RGB/hex
 * fields all together. Unlike the suggestions dropdown, this content
 * never varies in size (no row count to account for), so the main
 * process can size `ColorPickerOverlay`'s own `WebContentsView` to these
 * two fixed constants instead of anything measured. Must equal
 * `.color-picker__panel`'s own `width`/`height` in color-picker.css —
 * chosen so the panel's content (192px wheel + gaps + a fixed-size
 * recents grid + the fields row, all padding and border included) fits
 * exactly, with `box-sizing: border-box` making the CSS side of that
 * arithmetic explicit.
 */
export const COLOR_PICKER_PANEL_WIDTH_PX = 224;

/**
 * Size of `ExportMenu`'s dropdown. Fixed (two rows, never more), so main
 * sizes `ExportMenuOverlay`'s view from these. Height = 2 x 32px rows +
 * 2 x 4px padding + 2 x 1px border; must match export-menu.css.
 */
export const EXPORT_MENU_WIDTH_PX = 112;
export const EXPORT_MENU_HEIGHT_PX = 74;
/**
 * A Markdown tab's export menu has a third row (PDF, .md, .txt), as does the site trace's (PDF, Copy CSV, JSON):
 * 3 x 32px rows plus the same padding and border.
 */
export const EXPORT_MENU_MARKDOWN_HEIGHT_PX = 106;

/**
 * Size of the tab row's "+" menu (`NewTabMenu`, drawn by the same overlay as the export menu): a new tab, then the
 * six other kinds of tab. Height = 7 x 32px rows + 2 x 4px padding + 2 x 1px border; must match export-menu.css.
 */
export const NEW_TAB_MENU_WIDTH_PX = 224;
export const NEW_TAB_MENU_HEIGHT_PX = 234;

/**
 * Size of a page's right-click menu (drawn by the same overlay as the export menu), whose rows depend on the page and
 * what's selected in it: each row 32px, plus 2 x 4px padding and 2 x 1px border; must match export-menu.css.
 */
export const PAGE_MENU_WIDTH_PX = 240;
export const PAGE_MENU_ROW_HEIGHT_PX = 32;
export const PAGE_MENU_FRAME_PX = 10;

/**
 * How tall a page's right-click menu is.
 * @param rows How many rows it has.
 */
export function pageMenuHeight(rows: number): number {
  return rows * PAGE_MENU_ROW_HEIGHT_PX + PAGE_MENU_FRAME_PX;
}

/**
 * How long a dropdown drawn in a view of its own (the export and "+" menus, the address suggestions, the History
 * unit list) takes to fade in or out. Its page plays the fade (`useMenuFade`, `.menu-fade` in the menus' CSS) and
 * main takes the view off the window only once the fade out is done.
 */
export const MENU_FADE_MS = 150;

/**
 * The name of the function a Markdown tab's own page defines on `window`
 * for `TabManager.exportMarkdown` to call (via `executeJavaScript`, in the
 * page's own world) right before `printToPDF()`. Called with `true` it
 * switches the page to its print layout and resolves once that's drawn;
 * with `false` it goes back to the screen layout — same idea as
 * `TERMINAL_PREPARE_PRINT_GLOBAL`.
 */
export const MARKDOWN_PRINT_GLOBAL = '__portalogiaMarkdownPrint';
export const COLOR_PICKER_PANEL_HEIGHT_PX = 330;

/**
 * The `window` global `Terminal.tsx` hangs its print-preparation function
 * off of, and the exact source string `TabManager.exportToPdf` calls via
 * `executeJavaScript` to invoke it on a terminal tab's own
 * `WebContentsView` right before `printToPDF()` — see both call sites'
 * own doc comments. A shared constant rather than each side hard-coding
 * the name is what keeps them from silently drifting apart if either one
 * is ever renamed.
 */
export const TERMINAL_PREPARE_PRINT_GLOBAL = '__portalogiaPrepareTerminalPrint';

/** Accent colors cycled through, in order, as new workspaces are created. */
export const WORKSPACE_COLORS = [
  '#4285f4',
  '#ea4335',
  '#34a853',
  '#fbbc04',
  '#a142f4',
  '#00acc1',
] as const;

/**
 * Height, in CSS pixels, of the tab strip (the `.titlebar` row) at the top
 * of the window. Main uses it to tell when the pointer is on the tab row
 * (`titlebarHover.ts`). Must equal `--size-tab-bar-height` in `sizes.css`.
 */
export const TAB_STRIP_HEIGHT_PX = 48;

/**
 * The most tabs one workspace can hold. Enforced in the main process
 * (`TabManager.isWorkspaceFull`) for every way a tab can arrive — new tab,
 * terminal, duplicate, reopen, link-opened, dragged in from another
 * workspace — and mirrored in the tab bar, which hides its "+" button at the
 * limit. A tab shown from several windows counts once.
 */
export const MAX_TABS_PER_WORKSPACE = 7;

/**
 * The most workspaces that can exist at once. Enforced in the main process
 * (`TabManager.createWorkspace`, `createWorkspaceWithTab`, and File > New
 * Window in `main/index.ts`) and mirrored in the sidebar, which hides
 * its "New workspace" button at the limit and brings it back once one is
 * removed.
 */
export const MAX_WORKSPACES = 20;

/**
 * Smallest and largest font size, and the starting one, of a text box
 * (browser tab: CSS px; PDF tab: points, so the export matches the screen at
 * 100% zoom). `src/preload/tabTextBoxes.ts` and `ipc-schemas.ts` hold their
 * own copies of the range, for the reasons given there — keep all three in step.
 */
export const TEXT_BOX_FONT_SIZE_MIN = 8;
export const TEXT_BOX_FONT_SIZE_MAX = 48;
export const TEXT_BOX_FONT_SIZE_DEFAULT = 16;

/** How a text box's lines sit within its own width. */
export type TextBoxAlign = 'left' | 'center' | 'right';

/**
 * The units "Clear History" can clear back through, and the most of each it
 * offers (the History tab's number box is capped to match). Enforced in main
 * (`historyClearRequestSchema`) too, since the page that sends it isn't trusted.
 */
export const HISTORY_UNIT_LIMITS = {
  hours: 23,
  days: 6,
  weeks: 4,
  months: 12,
} as const;
export type HistoryUnit = keyof typeof HISTORY_UNIT_LIMITS;

/** The most visits the history keeps; past this, the oldest are dropped. */
export const HISTORY_MAX_ENTRIES = 50_000;

/**
 * The find bar's overlay view: its size, and its gap from the top-right
 * corner of the area the tab occupies. The bar's own page (`FindBar`) lays
 * itself out to fit this exactly — keep `find-bar.css` in step.
 */
export const FIND_BAR_WIDTH_PX = 440;
export const FIND_BAR_HEIGHT_PX = 44;
export const FIND_BAR_MARGIN_PX = 12;
/** How long the find bar's slide in from / out to the right edge takes. */
export const FIND_BAR_SLIDE_MS = 160;
