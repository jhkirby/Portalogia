# Portalogia Privacy Policy

*Effective: November 23, 2026*

Portalogia is a desktop web browser made by Joshua H. Kirby. This policy
explains what Portalogia stores, what it sends over the network, and what it
does not do.

**The short version:** Portalogia has no accounts, no analytics, no telemetry,
and no servers of its own. Everything it saves stays on your computer. The
developer never receives any of your data.

## What Portalogia stores on your computer

Portalogia saves the following in its profile folder so that it can work
between restarts. None of it leaves your computer.

| Data | What it is |
| --- | --- |
| Browsing history | Pages and PDFs you've opened, with titles and times |
| Recent searches | The words you searched for from the address bar, with times (never the results). Cleared with the history |
| Session and workspaces | Your open tabs and workspaces, so they come back after a restart |
| Workspace images | Saved sets of tabs you can reopen later |
| Bookmarks | Pages and notes you've bookmarked |
| Search settings | Your Brave Search API key (encrypted with your operating system's key store), whether Search with Google is on, and how many searches are left this month (numbers only, never what you searched for) |
| Annotations | Highlights, comments, text boxes and pen marks you add to web pages, PDFs and Markdown notes |
| Ad-blocker settings | Whether blocking is on, the sites you've allowed, and a cached copy of the filter lists |
| Website data | Cookies, cache, and site storage (such as local storage) that the websites you visit save, the same as in any browser |

Markdown notes you create or edit are saved wherever you choose to save them.
Code you run from a note runs on your own computer with interpreters you
already have installed, and its temporary files are deleted afterward. The
built-in terminal is a normal shell on your own computer.

### Where it's kept, and how to delete it

The profile folder is:

- **Windows:** `%APPDATA%\Portalogia`
- **macOS:** `~/Library/Application Support/Portalogia`
- **Linux:** `~/.config/Portalogia`

You can clear your history from the History page inside Portalogia. To erase
everything, quit Portalogia and delete the profile folder. Uninstalling
Portalogia may leave this folder behind, so delete it yourself if you want it
gone.

## What Portalogia sends over the network

Portalogia only connects to the internet to do what you ask it to do, plus two
kinds of background request: the ad blocker's filter lists, and the outside
temperature shown in the title bar.

- **Websites you visit.** Like any browser, Portalogia sends the sites you
  visit the usual information browsers send, such as your IP address, the
  page you're requesting, cookies those sites set earlier, and a user-agent
  string identifying the browser. What those sites do with it is governed by
  their own privacy policies.
- **Web searches.** The address bar starts in URL mode, where text that
  isn't a web address goes nowhere. In Search mode, what you type is sent,
  with your own API key, to the Brave Search API and shown on Portalogia's
  results page; Brave's privacy policy applies:
  <https://search.brave.com/help/privacy-policy>. Safe search is always set to
  strict. If you turn on Search with Google, or this month's Brave searches are
  used up, searches go to Google Search instead, and Google's privacy policy
  applies: <https://policies.google.com/privacy>. Search results are kept in
  memory only for the tab that showed them, and are gone when that tab closes
  or its history no longer includes the results page; they are never written to
  disk. The results page loads thumbnails straight from the sites that host
  them, which see your IP address as with any image on the web.
- **Ad-blocking filter lists.** When the ad blocker is on, Portalogia
  periodically downloads public filter lists maintained by Ghostery from
  GitHub (`raw.githubusercontent.com`). This request contains no information
  about you or your browsing. Blocking happens entirely on your computer.
- **The temperature in the title bar.** To show the outside temperature,
  Portalogia looks up your approximate location (about city level) from your
  public IP address, at most once an hour, by asking ipapi.co
  (<https://ipapi.co/privacy/>), or ipwho.is (<https://ipwho.is/>) if ipapi.co
  doesn't answer. Those services see your IP address. About every 10 minutes,
  Portalogia then sends those approximate coordinates to Open-Meteo
  (<https://open-meteo.com/en/terms>) to get the current temperature;
  Open-Meteo sees your IP address too, as any website would. Nothing about your
  browsing is sent, and the location isn't saved to disk.
- **Wi-Fi and battery status.** The Wi-Fi signal and battery level shown in
  the title bar are read from your computer and never leave it.
- **Site tracing (only when you ask).** When you open the site trace view
  (Trace in the Tools sidebar, or Ctrl+Alt+T), Portalogia runs your system's
  `tracert` on the page's own site, and again on any other host you pick in
  the view. It sends small network probes (ICMP) from your computer to that
  site and to the routers along the way. There's no separate prompt: opening
  the view is the request. Those routers and the site see your IP address, as
  they do for any traffic. Nothing is sent to Portalogia's developer or to any
  location service: each hop's country and network owner are looked up in
  databases that ship with Portalogia, on your computer. Location data:
  IP Geolocation by DB-IP (https://db-ip.com), licensed under CC BY 4.0
  (https://creativecommons.org/licenses/by/4.0/). One trace runs at a time, at most 30 hops, with a 30-second pause
  before the same site can be traced again. Trace results stay in memory and
  are gone when the tab changes page or closes; nothing about them is written
  to disk. Some workplaces and internet providers don't allow network
  diagnostic tools on their networks; if yours doesn't, don't use this
  feature there.
- **Spell-check dictionaries (Linux only).** On Linux, Chromium may download
  spell-check dictionaries from Google the first time they're needed. Windows
  and macOS use the operating system's built-in spell checker.

Portalogia does **not**:

- collect usage statistics, analytics, or crash reports;
- check in with or send anything to the developer;
- sell, share, or rent any information to anyone;
- show ads or track you for advertising.

## Site permissions

Portalogia denies websites access to your camera, microphone, location,
notifications, and other device permissions. The only permission it grants is
full-screen mode for web pages, such as a video player's full-screen button.

## Children

Portalogia doesn't collect personal information from anyone, including
children under 13.

## Changes to this policy

If a future version of Portalogia changes what it stores or sends, this policy
will be updated and its effective date changed. A new version of the policy
ships with each copy of the app.

## Contact

Questions about this policy can be sent to Joshua H. Kirby, the developer of
Portalogia.
