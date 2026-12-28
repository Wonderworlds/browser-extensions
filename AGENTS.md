# AGENTS.md

Monorepo of Chrome (MV3) extensions built with Bun, WXT, React 19, Tailwind v4 and shadcn/ui.

**Before changing anything, read and follow [GUIDELINES.md](./GUIDELINES.md).** It defines the architecture, security, permissions, storage, messaging, UI and testing rules.

## Commands

- Install: `bun install` (Bun ≥ 1.4.4 only — never npm, yarn or pnpm)
- New extension: `bun run new <kebab-name> [--display-name "..."]`
- Dev: `bun --filter @apps/<name> dev` (template: `bun run dev`)
- Build / zip: `bun --filter @apps/<name> build` / `zip`
- Clean: `bun --filter @apps/<name> clean` (builds, zips, caches) / `fclean` (+ `node_modules`, then `bun install`); `bun run clean` / `fclean` for the whole repository. Signing keys (`.pem`) are kept.
- Storybook: `bun run storybook`
- Checks: `bun run check` (Biome lint, `tsc` 7.1 typecheck, `bun test`)

## Rules of thumb

- Tests: `bun:test` only.
- Lint/format: Biome only (`bun run lint:fix`).
- Dependencies: add versions to the catalog in the root `package.json`, reference them with `"catalog:"`.
- Shared code goes in `packages/*`, not duplicated across `apps/*`.
