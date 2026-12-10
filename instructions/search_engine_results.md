- Create a custom layout for browser results, different than the google search results page.
- No AI overview
- For this list, assume the feature is not on it unless I list it
- Categories:
  - Websites (Web on google)
    - Show web title
    - No logo
    - Show full web address
    - Row view as in a table
    - Table format
    - Center on top will be a search bar that filters through the table in real time. This will not be a separate search bar since the browser search bar already acts as the primary search bar. This new bar will be a table filter bar
    - No description
    - Indication if bookmarked, also a button to bookmark toggle on/off
    - Batches of 100 results at  a time in the table. There will be a next button
  - Images
    - Will be laid out similar to how google already has them
      - Information will not be displayed below the images
      - There will not be related searches
      - There will still be filter options to filter images ![alt text](image-1.png)
    - Clicking on one will make it appear larger center screen
    - When it is center screen below the image it will show the web address it is from
    - There will be a button so that the user can click the web address
    - There will be a direct download button for the image (save it to a chosen directory on the filesystem)
    - There will also be a 'x' in the top right corner to close the image
  - Videos
    - Will be a grid format to display where the video thumbnails are large
    - Will keep the title and web address (title above the video and web address below)
    - Clicking on the video will take the user to the web address
    - There will be a search bar that filters just like the websites



## Decisions (from clarification, 2026-12-09)

These refine and, where they conflict, override the notes above.

### Results source
- Results come from the **Brave Search API, free tier** (web, image and video endpoints). No paid services, no scraping, and no restyling of Google's page.
- The API key is entered on the results page the first time (there's no Settings page) and stored encrypted, never in plain settings or logs. In dev it can come from `BRAVE_SEARCH_API_KEY` in `.env`, read when the app runs.
- No Brave attribution is shown (optional under Brave's terms, and only their exact "POWERED BY BRAVE" mark is allowed).
- Tests use hand-written data only; no real API responses are stored in the repo.
- The source sits behind a small provider interface, so another backend (e.g. a self-hosted SearXNG) can be added later without changing the results page.
- **Safe search is always strict** on web, images and videos. There is no setting to change it.

### Address bar: URL mode and Search mode
- A toggle button on the **right side of the address bar** switches between **URL mode** and **Search mode**. It has a tooltip and the shortcut **Ctrl+Shift+L**.
- **URL mode is the default**: every new tab and every app launch starts in it.
- In URL mode, text that isn't a URL does nothing except show a hint: "Not a URL. Press Ctrl+Shift+L to search."
- In Search mode, text opens the custom results page. The bar stays in Search mode until toggled back.

### Google button
- A toolbar button **to the left of the split-screen button** toggles a setting: while it's on, Search mode sends searches to google.com instead of the custom results page. The button shows its on/off state.

### Quota
- To save quota, nothing is fetched automatically: **no infinite scroll** anywhere. Each category has a **Load more** button that runs one new request and appends the next batch.
- Categories are fetched only when opened (Images and Videos aren't requested until their tab is clicked).
- Each tab keeps its last results page **in RAM only**, so Back and Reload to it cost no request. It's dropped when the tab searches again, navigates elsewhere, or closes, and on quit. Results are never written to disk (Brave's terms allow only transient storage).
- When the monthly quota runs out, searches **fall back to Google** and the toggle is **disabled**, with a tooltip saying the quota is used up and when it resets. The toggle turns back on when the quota resets. While it's disabled, the address bar behaves like a normal browser bar (URLs open, text searches Google).

### Websites
- **No column headers.** Each result is one neatly styled row: title, full URL and a bookmark indicator/toggle wired to the app's existing bookmarks.
- **Batches of 20** (Brave's per-request maximum), not 100, with **Load more** in place of Next. Brave stops after about 200 results per query; Load more disappears at the end.
- The filter bar matches **title and URL**, case-insensitive, live, on loaded results only (no request).

### Images
- Filters: **time, size and type.** Colour and usage rights aren't offered by the API and are dropped. Time is passed to the API; size and type are filtered in the app from each result's dimensions and format.
- The centred viewer, source URL, visit button, download (save dialog **every time**) and ✕ are as above.

### Videos
- A grid **3 boxes wide**. Each box shows the title above a large thumbnail, with the URL below. Clicking opens the video's page.
- Has a filter bar that behaves like the websites one (title and URL, live).
- **Load more** button, no infinite scroll.
