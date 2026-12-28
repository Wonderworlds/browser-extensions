# Reading Tracker

> One reading list for manga, comics and novels, across all your sites.

Read as usual on the sites you follow: the extension notes the chapter and the page, marks
chapters as read and keeps one library, whatever the site. Chrome 120+, Firefox 140+ and
Opera 106+.

## Commands

```bash
bun --filter @apps/reading-tracker dev             # Chrome with hot reload (or dev:firefox, dev:opera)
bun --filter @apps/reading-tracker build           # .output/chrome-mv3
bun --filter @apps/reading-tracker build:firefox   # .output/firefox-mv3
bun --filter @apps/reading-tracker build:opera     # .output/opera-mv3
bun --filter @apps/reading-tracker zip             # store-ready zip (zip:firefox, zip:opera: + sources)
bun --filter @apps/reading-tracker e2e             # journeys in real Chrome and Firefox, headless, and the Opera build in Chrome
bun apps/reading-tracker/scripts/fixture-site.ts   # fake reading sites for manual tests
```

Unit tests live next to the code and run from the repository root with `bun test`.
The journeys need `google-chrome` (or `CHROME=…`) and `geckodriver`; add `chrome`, `firefox` or `opera` to
`bun e2e/run.ts` to run a single browser on the last test build. Screenshots: `.output/e2e/shots`.

### Install a build

- **Chrome**: `chrome://extensions` → developer mode → _Load unpacked_ → `.output/chrome-mv3`.
- **Firefox**: `about:debugging#/runtime/this-firefox` → _Load Temporary Add-on_ →
  `.output/firefox-mv3/manifest.json`. Firefox removes it when it closes, **with its data**: export
  the library first. A permanent installation needs a file signed by addons.mozilla.org.
- **Opera**: `opera://extensions` → developer mode → _Load unpacked_ → `.output/opera-mv3`. The
  reading list can also be opened from Opera's sidebar.

## How it works

| Piece                       | Role                                                                                                                                |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `lib/model.ts`              | The library: sites, works, sagas, tags. A work has one _source_ per site, each with its own chapter numbers.                        |
| `lib/commands.ts`           | Every change of the library is a command: a pure function, with a patch to undo it.                                                 |
| `lib/lists.ts`              | The reading lists: one library each, in its own storage item. `lib/move.ts` moves works between them.                               |
| `lib/engine/`               | Background. `store.ts` is the single writer (one transaction at a time); `pages.ts` and `questions.ts` decide, purely.              |
| `lib/page/`                 | Reads a page without knowing the site: address, titles, chapters, reading area, position.                                           |
| `entrypoints/page.content/` | Injected at runtime into the followed sites only. Reads the page, follows the scrolling, displays the frames.                       |
| `entrypoints/toast/`        | Questions and messages about the page (follow this site? this work?), in a frame.                                                   |
| `entrypoints/panel/`        | The library, in a frame. Docked: the browser's side panel in Chrome, a narrowed page in Firefox and Opera.                          |
| `entrypoints/options/`      | Library as a table or as cards (filters, tags, sections per saga or author) and settings (sites, ignored works, export and import). |
| `entrypoints/grant/`        | Small window that asks for the permission of a site, in Firefox: a frame in a page cannot.                                          |

### When a chapter counts as read

- its end stayed on screen for a moment, after scrolling;
- or the site's "next chapter" button was used;
- or, for a site set to "chapters only", its page stayed open for ten seconds.

Nothing is asked at the end of a chapter. Opening a chapter further than the next one asks first.

### Ratings, comments and favorites

All optional, on the sheet of a work. The end of a work, and the first time its last published
chapter is read, offer to rate and comment it; Settings → _Offers_ turns this off. "Not rated"
(`null`) is not the lowest rating. Merging two copies loses neither a rating nor a favorite.

### Reading lists

Settings → _Lists_. A list is a whole library: its own works, tags, sagas, ignored works and
followed sites. Nothing in a list says what another one contains. The list is chosen for a window,
from its name at the top of the panel or of the options; a new window always opens the default one,
and a dot on the icon tells that another one is open. Works selected in the table can be moved to
another list, with their progress. An export contains the open list only.

A list other than the default one can have a password. It is asked in each window that opens the
list, which stays open there until _Lock_, another choice, or the end of the window. The password
hides the list and does not encrypt it: only its digest is kept, but the library stays readable in
the files of the browser, and in a file exported. An extension cannot check who is there (no access
to the password of the computer), so "Forgotten password" simply replaces it, until lists can be
tied to an account.

A transaction of the background always names its list, most often the one of the window of a tab:
nothing falls back to the default list when it cannot be known. The permission of a site is shared
by the lists, and given back when none of them follows it.

### Types of works

Settings → _Types of works_. Each list has its own types (Manga, Webtoon and Novel at first, all
removable), and each type has its tab in the library. The search, the filters and the sort stay from
one tab to another. A work has one type, or none: "No type" only appears when it has works. A site
can give a type to the works added from it (asked when the site is added, then in its details); another one can be chosen when a work is added.

The novel and the manga of the same story are two works, linked as versions: each keeps its progress
and its rating. When a site shows a title already followed in another type, another version is
offered first; versions can also be linked, created or unlinked in the sheet of a work. A link only
exists inside a list: a version moved alone to another list loses it.

### Languages

French by default, English in the settings. `t()` (`lib/i18n.ts`) reads `public/_locales` itself,
because `browser.i18n` always follows the browser: only the texts of the manifest (name in the
list of extensions, shortcuts) still do.

### Another browser or computer

Settings → _Data_ → **Export**, then **Import** in the other browser. Merging keeps the furthest
progress and never duplicates a work; importing the same file twice changes nothing. Each browser
then asks again for the permission of the sites: a file cannot grant it.

## Permissions

| Permission                                 | Why                                                                                      |
| ------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `storage`                                  | The library and the settings, on this device only.                                       |
| `unlimitedStorage`                         | A library of a thousand works, with their chapters, may exceed the 10 MB of `storage`.   |
| `activeTab`                                | Offer to follow the open site after a click on the icon, before any permission is given. |
| `scripting`                                | Inject the content script into the followed sites only.                                  |
| `contextMenus`                             | "Follow this site" in the menu of a page.                                                |
| `sidePanel` (Chrome)                       | The docked panel.                                                                        |
| `tabs` (**optional**)                      | Name the open site in the docked panel, to add it there. Asked on the first use only.    |
| `http://*/*`, `https://*/*` (**optional**) | Never granted at install: each site is asked for separately, when the user follows it.   |

## Privacy

There is no server. The extension only contacts the sites being read: it loads the covers they
publish and, once per work, the work's own page, to know its authors and how
many chapters exist. Feedback opens a
public GitHub form in a tab; nothing is sent without the user.

Covers are loaded from the site that published them each time they are displayed, without telling
which page is open. A followed site can notice that a message is displayed on its own pages, but
never read it, nor the library.

## Known limits

- Sites are read without a dedicated adapter: when a title, a cover or the reading area is not
  found, the user points at it once and it is remembered for the site.
- Readers that show one page at a time are resumed at the chapter, not at the page.
- Opera: an extension cannot open the browser's sidebar. On a page where nothing can be displayed,
  the icon opens the library in a tab.
- New chapters are not looked for; there is no automatic synchronisation yet.
