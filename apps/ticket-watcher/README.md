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
bun apps/ticket-watcher/scripts/fixture-server.ts   # local ticket page for manual tests
```

Tests live next to the code (`src/lib/**/*.test.ts`) and run from the repository root with `bun test`.

## How it works

| Piece                          | Role                                                                                                                                                                                |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entrypoints/offscreen/`       | Hidden extension page ticking every second (tab timers are throttled to 1/min, alarms to 2/min). Also plays the alert sound.                                                        |
| `entrypoints/background.ts`    | Wiring only; `lib/engine.ts` decides which watcher is due, runs checks, escalates blocking pages and sends alerts. No state in memory.                                              |
| `entrypoints/watcher.content/` | Injected at runtime into watched tabs only. Reads the page: either a copy fetched from the tab (same cookies, nothing reloads) or the live page after a reload.                     |
| `lib/strategies/`              | Strategy pattern, one class per site (`generic`, `ticketmaster`, `fnac-spectacles`) behind `SiteStrategy`; `registry.ts` picks one from the URL. A user rule overrides any of them. |
| `lib/notifiers/`               | Strategy pattern for channels (`desktop`, `ntfy`, `telegram`) behind `Notifier`; every alert goes to every ready channel in parallel, each with its own timeout.                    |
| `lib/throttle.ts`              | Measures the real delay between checks and how Chrome sees the tab (dedicated window, background, minimized) so the popup can show the slow-down and offer a dedicated window.      |

### Check modes

- **Automatic** (default): reads a fetched copy; if the copy says nothing (page built by
  JavaScript) or only real navigation gets past an anti-bot check, switches to reloading.
- **Read a copy**: never reloads the tab.
- **Reload**: reloads the tab like F5, then reads it once it has rendered.

Each delay gets ±20 % jitter; errors and HTTP 429 back off exponentially (up to 5 min).
Once a ticket is found the watcher **stops checking**, so a reload never throws you out of the
purchase, and a reminder is sent 30 s later if the alert was not acknowledged.

### Blocking pages (anti-bot checks, waiting rooms)

The extension never solves, clicks or bypasses them, and does not spoof anything. It runs in your
own browser with your own session, which usually passes. When a check appears anyway:

1. **Passive wait**: reload once and only watch the page for 20 s; many checks validate themselves.
2. **Slow down**: two more passive tries, with the interval doubled each time.
3. **Ask you**: "Action required" alert on every channel; the watcher then only observes the live
   tab and resumes on its own once the page is back.

Waiting rooms (Queue-it) are never reloaded: you are alerted immediately so you keep your place.

## Permissions

| Permission                                              | Why                                                                                                                                         |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `storage`                                               | Watchers and their state (local), notification channels including the ntfy topic and Telegram token (local only), theme (sync).             |
| `alarms`                                                | Watchdog every 30 s that revives the clock, and the 30 s reminder after an alert.                                                           |
| `notifications`                                         | Desktop alert that stays on screen until clicked.                                                                                           |
| `offscreen`                                             | The one-second clock (not throttled like tab timers) and the alert sound.                                                                   |
| `scripting`                                             | Injects the page reader into watched tabs only, when a check runs.                                                                          |
| `activeTab`                                             | Reads the URL and title of the current tab when you click **Watch this tab**.                                                               |
| `power`                                                 | Keeps the computer awake while a watcher is running (released as soon as none is).                                                          |
| `https://*/*` (optional, requested per site at runtime) | Asked for one site at a time: the ticket site you choose to watch, and the ntfy server / `api.telegram.org` when you enable those channels. |
| `http://localhost/*`, `http://127.0.0.1/*` (optional)   | Same, for a self-hosted ntfy server or the local test page.                                                                                 |

## Calibrating a site strategy

The Ticketmaster and Fnac Spectacles markers come from the sites' usual wording ("Réserver",
"Choisir mes places", "Complet", "Plus de places disponibles", waiting list). Sites change: if a
page is misread, set a **detection rule** on the watcher (options page), then update the
strategy's markers and add a test with the real page's HTML in `strategies.test.ts`.
