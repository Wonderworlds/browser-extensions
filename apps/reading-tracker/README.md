# Reading Tracker

> One reading list for manga, comics and novels, across all your sites.

## Commands

```bash
bun run dev        # Chrome with hot reload
bun run build      # production build in .output/chrome-mv3
bun run zip        # store-ready zip in .output
bun run typecheck
```

Tests live next to the code (`src/lib/*.test.ts`) and run from the repository root with `bun test`.

## Structure

| Path                            | Role                                         |
| ------------------------------- | -------------------------------------------- |
| `src/entrypoints/background.ts` | Service worker: message handlers, badge      |
| `src/entrypoints/popup/`        | Toolbar popup                                |
| `src/entrypoints/options/`      | Options page (form validated with zod)       |
| `src/entrypoints/content/`      | Content script, UI rendered in a Shadow DOM  |
| `src/lib/protocol.ts`           | Typed message contract between contexts      |
| `src/lib/storage.ts`            | Declared, validated, versioned storage items |
| `public/_locales/`              | i18n messages (`en` is the default locale)   |
| `public/icon/`                  | Placeholder icons: replace before publishing |

## Permissions

| Permission                               | Why                                                              |
| ---------------------------------------- | ---------------------------------------------------------------- |
| `storage`                                | Persist user settings (sync) and the click counter (local).      |
| `https://example.com/*` (content script) | Demo widget. Replace with the sites this extension really needs. |
