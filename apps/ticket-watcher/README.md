# Ticket Watcher

> Watches ticket pages and alerts you instantly, on your computer and phone, when a ticket or
> slot becomes available.

Resale tickets and freed-up slots go to whoever clicks first. Instead of pressing F5 in front of
the page, open it, click **Watch this tab** in the popup, and get a desktop notification with a
loud sound plus a push on your phone (ntfy and/or Telegram) the moment it becomes available.
The extension only reads pages: **you** click and pay.

## Commands

```bash
bun --filter @apps/ticket-watcher dev     # Chrome with hot reload
bun --filter @apps/ticket-watcher build   # production build in .output/chrome-mv3
bun --filter @apps/ticket-watcher zip     # store-ready zip in .output
bun --filter @apps/ticket-watcher dev:firefox    # Firefox with hot reload
bun --filter @apps/ticket-watcher build:firefox  # Firefox build in .output/firefox-mv2
bun --filter @apps/ticket-watcher zip:firefox    # Firefox zip (+ sources zip) for addons.mozilla.org
bun apps/ticket-watcher/scripts/fixture-server.ts   # local ticket page for manual tests
```

Tests live next to the code (`src/lib/**/*.test.ts`) and run from the repository root with `bun test`.

## How it works

| Piece                          | Role                                                                                                                                                                                      |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entrypoints/offscreen/`       | Hidden extension page ticking every second (tab timers are throttled to 1/min, alarms to 2/min). Also plays the alert sound.                                                              |
| `entrypoints/background.ts`    | Wiring only; `lib/engine.ts` decides which watcher is due, runs checks, escalates blocking pages and sends alerts. No state in memory.                                                    |
| `entrypoints/watcher.content/` | Injected at runtime into watched tabs only. Reads the page: either a copy fetched from the tab (same cookies, nothing reloads) or the live page after a reload.                           |
| `lib/strategies/`              | Strategy pattern, one class per site (`generic`, `ticketmaster`, `fnac-spectacles`) behind `SiteStrategy`; `registry.ts` picks one from the URL. A watcher's own condition replaces them. |
| `lib/notifiers/`               | Strategy pattern for channels (`desktop`, `ntfy`, `telegram`) behind `Notifier`; every alert goes to every ready channel in parallel, each with its own timeout.                          |
| `lib/throttle.ts`              | Measures the real delay between checks and how Chrome sees the tab (dedicated window, background, minimized) so the popup can show the slow-down and offer a dedicated window.            |

### Check modes

- **Automatic** (default): reads a fetched copy; if the copy says nothing (page built by
  JavaScript) or only real navigation gets past an anti-bot check, switches to reloading.
- **Read a copy**: never reloads the tab.
- **Reload**: reloads the tab like F5, then reads it once it has rendered.

Each delay gets ±20 % jitter; errors and HTTP 429 back off exponentially (up to 5 min).
Once a ticket is found the watcher **stops checking**, so a reload never throws you out of the
purchase, and a reminder is sent 30 s later if the alert was not acknowledged.

### What a watcher waits for

Options page → watcher → **What to wait for**. Both editors save the same `WatchSpec`
(`lib/spec.ts`): a source gives elements, filters keep the wanted ones, a condition decides.

- **Easy**: a sentence to complete — the site's own detection, a text appears, a text
  disappears, or a number reaches at least N ("3 places", or how many times a text appears).
  Plain text, case ignored.
- **Expert**: CSS selectors and regular expressions, or a **request of the page**:
  - _Find requests_ lists the data requests the page already made (Performance API: nothing is
    intercepted, no extra permission); they are remembered per site. A "Copy as cURL" command
    can be pasted instead: only its URL is kept, cookies and tokens are dropped.
  - _Preview_ replays the GET once from the tab and finds the JSON lists; id, start, end and
    label fields are guessed and can be changed.
  - Date parameters (`start=2026-12-07`) can be **rolling**: today + N days at every check.
  - Alert on **new elements** (default: an element is reported once, by its id), a non-empty
    list, at least N elements, or a field value.
  - **Filters** on the start date: week days, start time window, excluded dates, minimum notice.
- **Test now** runs the condition once on the watched tab and shows what it would decide.

Requests are GET only, same site as the watched page, sent from the tab with its session;
responses over 2 MB are ignored.

### Fast refresh (popup → second tab)

Reloads the **active tab** every 0.5–5 s, in 0.1 s steps (the delay counts from the end of each page load) and
alerts when the page changed in a _relevant_ way, then stops so a reload never loses the
purchase. One tab at a time; state in `session` storage only. Relevance (`lib/fast/`):

1. **Snapshot**: the page (or an optional zone: a CSS selector, typed or picked in the page
   with the crosshair button, like the browser inspector) as text blocks; clock times, "3 min ago"
   and long ids are normalized away; numbers and plurals do not change a block's _shape_.
2. **Calibration**: the first 3 reloads never alert; blocks that came and went, and positions
   whose text changed (ads, carousels, viewer counts), are noise from then on.
3. **Diff**: added / removed blocks, blocks that became clickable, numbers that changed.
4. **Score**: purchase button appearing or becoming clickable, or a sold-out / "no slot" notice
   disappearing = 100; more places / "available" = 50; other new or removed text = 10 each
   (max 40), +20 when over 15 % of the page changed. Alert at ≥ 100 (Low), 50 (Medium), 10 (High).

Below 2 s the popup warns about blocking; a challenge or queue stops the fast refresh with an
alert, never a bypass. The offscreen clock ticks every 250 ms while it runs.

### Blocking pages (anti-bot checks, waiting rooms)

The extension never solves, clicks or bypasses them, and does not spoof anything. It runs in your
own browser with your own session, which usually passes. When a check appears anyway:

1. **Passive wait**: reload once and only watch the page for 20 s; many checks validate themselves.
2. **Slow down**: two more passive tries, with the interval doubled each time.
3. **Ask you**: "Action required" alert on every channel; the watcher then only observes the live
   tab and resumes on its own once the page is back.

Waiting rooms (Queue-it) are never reloaded: you are alerted immediately so you keep your place.

## Firefox

The Firefox build is **Manifest V2** (`--mv2`, set by the `*:firefox` scripts): its background
page is persistent and has a DOM, so it runs the clock and plays the sound itself. Every browser
difference lives in `src/lib/platform.ts`:

| Chrome (MV3)                                         | Firefox (MV2)                                     |
| ---------------------------------------------------- | ------------------------------------------------- |
| Clock and sound in an offscreen document             | Clock and sound in the persistent background page |
| `power` keeps the computer awake                     | Nothing: disable sleep yourself for long sessions |
| Watched tabs marked not discardable                  | Nothing: Firefox may unload a tab on low memory   |
| Notifications stay on screen, with Open / OK buttons | Plain notification: click it to open the page     |
| `optional_host_permissions`                          | Host patterns in `optional_permissions`           |

Install:

- **To try it** (removed when Firefox closes): `about:debugging#/runtime/this-firefox` →
  _Load Temporary Add-on…_ → `.output/firefox-mv2/manifest.json`.
- **To keep it**: sign it as an _unlisted_ add-on on addons.mozilla.org (upload the
  `zip:firefox` output; it is not published, you get a signed `.xpi`), or, on Firefox Developer
  Edition / Nightly only, set `xpinstall.signatures.required` to `false` in `about:config` and
  install the zip. The add-on id (`ticket-watcher@extensions.local`, in `wxt.config.ts`) can be
  changed before the first signing, not after.
- Data consent (`data_collection_permissions`, Firefox 140+): nothing is required (desktop
  alerts stay in the browser); _browsing activity_ and _website content_ are optional and asked
  when you save ntfy or Telegram, since alerts then send the page URL, title and found text to
  the server you chose.

## Permissions

| Permission                                              | Why                                                                                                                                         |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `storage`                                               | Watchers and their state (local), notification channels including the ntfy topic and Telegram token (local only), theme (sync).             |
| `alarms`                                                | Watchdog every 30 s that revives the clock, and the 30 s reminder after an alert.                                                           |
| `notifications`                                         | Desktop alert that stays on screen until clicked.                                                                                           |
| `offscreen` (Chrome only)                               | The one-second clock (not throttled like tab timers) and the alert sound.                                                                   |
| `scripting`                                             | Injects the page reader into watched tabs only, when a check runs.                                                                          |
| `activeTab`                                             | Reads the URL and title of the current tab when you click **Watch this tab**.                                                               |
| `power` (Chrome only)                                   | Keeps the computer awake while a watcher is running (released as soon as none is).                                                          |
| `https://*/*` (optional, requested per site at runtime) | Asked for one site at a time: the ticket site you choose to watch, and the ntfy server / `api.telegram.org` when you enable those channels. |
| `http://localhost/*`, `http://127.0.0.1/*` (optional)   | Same, for a self-hosted ntfy server or the local test page.                                                                                 |

## Calibrating a site strategy

The Ticketmaster and Fnac Spectacles markers come from the sites' usual wording ("Réserver",
"Choisir mes places", "Complet", "Plus de places disponibles", waiting list). Sites change: if a
page is misread, give the watcher its own condition (options page), then update the
strategy's markers and add a test with the real page's HTML in `strategies.test.ts`.

`bun apps/ticket-watcher/scripts/fixture-server.ts` also serves `/slots`, a calendar whose
`/slots.json` request answers an empty list, then three slots: a test bed for request watchers;
and `/live`, a noisy page (clock, rotating ad, viewer count) that goes on sale after `?after=` s,
for the fast refresh.
