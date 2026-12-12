# browser-extensions

Monorepo for building Chrome (Manifest V3) extensions quickly, on a shared, maintained base.

**Stack:** Bun ≥ 1.4.4 · TypeScript 7.1 · WXT · React 19 · Tailwind v4 · shadcn/ui (Radix) · zod · Storybook · Biome · `bun:test`

## Getting started

```bash
bun install
bun run dev            # template extension in Chrome with hot reload
bun run storybook      # component library on http://localhost:6006
bun run check          # lint + typecheck + tests
```

## Create an extension

```bash
bun run new tab-manager --display-name "Tab Manager" --description "Tame your tabs."
bun --filter @apps/tab-manager dev
```

This copies `packages/template` to `apps/tab-manager`, renames it, generates placeholder icons and installs dependencies. The new extension only holds its own code: config, UI and utilities come from the shared packages, so improving them improves every extension.

## Layout

```
apps/                  your extensions
packages/
  template/            reference extension (popup, options, background, Shadow-DOM content script)
  ui/                  @repo/ui — shadcn components, theme, Storybook
  extension-kit/       @repo/extension-kit — typed messaging, validated storage, Shadow DOM, hooks, logger
  wxt-config/          @repo/wxt-config — shared WXT preset
  tsconfig/            @repo/tsconfig — strict TS configs
scripts/               new-extension, icon generator, env guard, test setup
```

Design and coding rules: **[GUIDELINES.md](./GUIDELINES.md)**.
