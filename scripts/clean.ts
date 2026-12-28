/**
 * Removes what can be generated again, below the current folder (an app, or the whole repository).
 *
 *   bun run clean    # builds, zips and caches
 *   bun run fclean   # the same, and node_modules: run `bun install` afterwards
 */
import { readdir, rm, rmdir } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";

const GENERATED = new Set([".output", ".wxt", "coverage", "storybook-static"]);
const INSTALLED = "node_modules";
/** Signing keys, which Chrome writes next to the build: a new key means a new extension id. */
const KEPT = /\.pem$/;

/** Removes a folder except the files to keep. Returns those. */
async function empty(folder: string): Promise<string[]> {
  const files = await readdir(folder, { recursive: true, withFileTypes: true });
  const kept = files
    .filter((file) => file.isFile() && KEPT.test(file.name))
    .map((file) => join(file.parentPath, file.name));
  if (kept.length === 0) {
    await rm(folder, { recursive: true, force: true });
    return [];
  }
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (kept.some((file) => file.startsWith(`${path}/`))) {
      await empty(path);
    } else if (!kept.includes(path)) {
      await rm(path, { recursive: true, force: true });
    }
  }
  return kept;
}

/** Folders and files to remove, without entering them. Links are not folders: never followed. */
async function generatedIn(folder: string, installs: boolean): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true });
  const found = entries.map(async (entry) => {
    const path = join(folder, entry.name);
    if (!entry.isDirectory()) {
      return entry.isFile() && entry.name.endsWith(".tsbuildinfo") ? [path] : [];
    }
    if (entry.name === INSTALLED) {
      return installs ? [path] : [];
    }
    if (GENERATED.has(entry.name)) {
      return [path];
    }
    return entry.name === ".git" ? [] : generatedIn(path, installs);
  });
  return (await Promise.all(found)).flat();
}

export async function clean(
  root: string,
  { installs = false }: { installs?: boolean } = {},
): Promise<{ removed: string[]; kept: string[] }> {
  const removed = await generatedIn(root, installs);
  const kept: string[] = [];
  for (const path of removed) {
    if (GENERATED.has(basename(path))) {
      kept.push(...(await empty(path)));
    } else {
      await rm(path, { recursive: true, force: true });
    }
    // `wxt <typo>` creates a folder with only a build in it: it goes with its build.
    const parent = dirname(path);
    if (parent !== root && (await readdir(parent)).length === 0) {
      await rmdir(parent);
    }
  }
  return { removed, kept };
}

if (import.meta.main) {
  const root = process.cwd();
  const { removed, kept } = await clean(root, { installs: Bun.argv.includes("--installs") });
  for (const path of removed) {
    console.info(`✔ cleaned ${relative(root, path)}`);
  }
  for (const path of kept) {
    console.info(`• kept ${relative(root, path)} (signing key)`);
  }
  if (removed.length === 0) {
    console.info("Nothing to clean.");
  }
}
