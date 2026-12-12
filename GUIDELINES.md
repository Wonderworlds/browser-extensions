# Guidelines — browser extensions monorepo

Source of truth for how extensions are designed and written in this repository.
Humans and AI agents (see `CLAUDE.md`, `AGENTS.md`) must follow it. When a rule is wrong,
change it here first, then the code.

## 1. Repository layout

| Package                                          | Role                                                                                              |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `packages/template`                              | Reference extension, copied by `bun run new <name>`. Must always build, typecheck and pass tests. |
| `packages/ui` (`@repo/ui`)                       | shadcn/ui components (Radix + Tailwind v4), theme tokens, Storybook.                              |
| `packages/extension-kit` (`@repo/extension-kit`) | Typed messaging, validated storage, Shadow DOM mounting, page mounting, React hooks, logger.      |
| `packages/wxt-config` (`@repo/wxt-config`)       | Shared WXT preset (`defineExtensionConfig`).                                                      |
| `packages/tsconfig` (`@repo/tsconfig`)           | Shared strict TypeScript configs.                                                                 |
| `apps/*`                                         | Real extensions.                                                                                  |

- **Keep extensions thin.** Code needed by two extensions moves to `@repo/extension-kit` or `@repo/ui`; never copy it between apps.
- Improvements to the template go into `packages/template` (new extensions benefit) and, if useful, into shared packages (existing ones benefit).
- Dependency versions live in the root `package.json` **catalog**; packages reference them with `"catalog:"`. Workspace packages use `"workspace:*"`.
- Shared packages are consumed as TypeScript source (no build step); expose files through `package.json#exports` only.

## 2. Tooling

- **Bun ≥ 1.4.4 only** (`bun install`, `bun run`, `bun test`, `bunx`). npm/yarn/pnpm are rejected by the `preinstall` guard. Node ≥ 24 (26 recommended, see `.node-version`) is only used by tools that need it.
- **TypeScript 7.1** (native compiler) for type checking only (`tsc --noEmit`). Transpiling is done by WXT/Vite.
- **WXT** builds extensions; **Storybook** documents `@repo/ui`. They are the only places Vite is used.
- **Biome** lints and formats everything. No ESLint/Prettier.
- **lefthook**: pre-commit runs Biome on staged files, pre-push runs typecheck and tests.
- `bun run check` = lint + typecheck + tests. It must pass before any merge.

## 3. Extension architecture

```
src/
  entrypoints/      # one file or folder per WXT entrypoint, thin: wiring only
  lib/              # business logic: pure, browser-agnostic where possible, unit tested
  components/       # React components specific to this extension
public/_locales/    # i18n messages
public/icon/        # icons 16/32/48/96/128
```

- Entrypoints wire things together; logic belongs in `src/lib` where it can be tested without a browser.
- Imports are explicit (`imports: false` in the preset): `import { browser } from "wxt/browser"`, `import { defineBackground } from "wxt/utils/define-background"`. No auto-imported globals.
- Use the `@/` alias for `src/`.

## 4. Manifest V3 and the service worker

- The background service worker can be stopped at any time: **no state in memory**. Persist state with storage, schedule with `browser.alarms`, never with `setTimeout`/`setInterval` for anything longer than a few seconds.
- Register every listener **synchronously** at the top level of `defineBackground`, never after an `await`.
- Keep the background bundle small: no React, no UI code.

## 5. Permissions

- Request the **minimum**. Prefer `activeTab` over host permissions, and `optional_permissions` / `optional_host_permissions` requested at runtime (from a user gesture) over install-time permissions.
- Content script `matches` must be as narrow as possible. Never `<all_urls>` without a documented reason.
- Every permission and host pattern is justified in the extension's `README.md` (table "Permissions"). This text is reused for the Chrome Web Store review.

## 6. Security

- MV3 default CSP only: no `eval`, `new Function`, remote code or remotely hosted scripts.
- Never inject page or user data with `innerHTML` / `dangerouslySetInnerHTML` (Biome enforces it); let React escape it.
- Treat everything from a web page, from another extension, from the network and from storage as **untrusted**: validate it with zod.
- Messages: handlers only accept messages from this extension (`defineMessaging` checks `sender`). Content scripts are less trusted than extension pages: never let them trigger privileged actions without validation.
- Never store secrets in the bundle. Tokens obtained at runtime go to `storage.session` or `storage.local`, never `sync`.

## 7. Messaging

- One contract per extension: `src/lib/protocol.ts`, built with `defineMessaging` from `@repo/extension-kit/messaging`, with a zod schema for the input **and** the output of every message.
- No raw `browser.runtime.sendMessage` / `onMessage`.
- One handler per message type, registered in the background (or in the context that owns the data).

## 8. Storage

- All items are declared in `src/lib/storage.ts` with `defineValidatedItem` (schema + fallback). No raw `browser.storage` calls.
- `sync:` for small user preferences (quota ≈ 100 KB), `local:` for data and caches, `session:` for ephemeral secrets.
- Changing the shape of a stored value: bump `version` and add a migration. Never break existing users' data.
- UI reads storage with `useStorageItem`; it re-renders on changes from any context.

## 9. Content scripts

- UI is always rendered in a **Shadow DOM** via `mountShadowUi` with `cssInjectionMode: "ui"`: no style leaks in either direction, overlays (dialogs, menus, tooltips) stay inside the shadow root.
- Never modify the host page's DOM or styles beyond what the feature needs, and undo it on `ctx.onInvalidated`.
- Use `ctx.setTimeout`, `ctx.addEventListener`, ... so everything stops when the extension is updated or disabled.
- Keep content scripts light: import heavy code lazily (`await import()`), check whether the feature is enabled before mounting anything.

## 10. UI

- Use `@repo/ui` components and theme tokens (`bg-background`, `text-muted-foreground`...). No hard-coded colours, no other component library.
- A missing component is added to `@repo/ui` (`bunx --bun shadcn@latest add <name>` from `packages/ui`, then fix imports to `@repo/ui/...` and portals to `usePortalContainer()`), **with a story** and, when it has behaviour, a `bun:test` test.
- Every page supports light and dark themes (`useTheme`) and is accessible: keyboard navigation, visible focus, labels on every control, `aria-label` on icon-only buttons. Storybook's a11y addon must report no violations.
- Popup: width ≤ 400 px, height ≤ 600 px, usable instantly (no blocking spinner: render the fallback, then the stored value).
- Pages are mounted with `mountPage` (`StrictMode`, tooltips, toasts).

## 11. Internationalisation

- No user-facing string in code: add it to `public/_locales/en/messages.json` (default) and every other locale, then use `t("key")` (typed).
- Manifest name and description use `__MSG_extName__` / `__MSG_extDescription__`.

## 12. Tests and quality

- Tests use **`bun:test` only** (`import { test, expect, mock } from "bun:test"`), next to the code (`foo.ts` → `foo.test.ts`). happy-dom and WXT's fake browser are preloaded (`scripts/test-setup.ts`).
- Required: every function in `src/lib`, every shared package module, every UI component with behaviour.
- TypeScript strict (see `@repo/tsconfig`): no `any`, no non-null assertions, no `@ts-ignore` (`@ts-expect-error` with a reason only in tests).
- Log through `createLogger(scope)`, not `console.log`.
- Conventional commits (`feat(tab-manager): ...`, `fix(ui): ...`).

## 13. Release

- `bun --filter @apps/<name> zip` produces the store archive. Bump `version` in the extension's `package.json` (it becomes the manifest version) for every release.
- Replace the placeholder icons and check the permission table before the first submission.
