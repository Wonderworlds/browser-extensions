import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clean } from "./clean";

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "clean-"));
  for (const file of [
    "src/index.ts",
    ".output/chrome-mv3/manifest.json",
    ".output/app.zip",
    ".wxt/tsconfig.json",
    "typo/.output/chrome-mv3/manifest.json",
    "node_modules/dep/.output/index.js",
  ]) {
    await Bun.write(join(root, file), "x");
  }
});
afterEach(() => rm(root, { recursive: true, force: true }));

const list = async () => (await readdir(root)).toSorted();

test("clean removes the builds and the caches, not the sources nor the installs", async () => {
  await clean(root);
  expect(await list()).toEqual(["node_modules", "src"]);
  expect(await Bun.file(join(root, "node_modules/dep/.output/index.js")).exists()).toBe(true);
});

test("fclean removes the installs too, without following their links", async () => {
  await symlink(join(root, "src"), join(root, "node_modules/linked"));
  await clean(root, { installs: true });
  expect(await list()).toEqual(["src"]);
  expect(await readdir(join(root, "src"))).toEqual(["index.ts"]);
});

test("a signing key is never removed", async () => {
  await Bun.write(join(root, ".output/chrome-mv3.pem"), "key");
  await Bun.write(join(root, ".output/keys/old.pem"), "key");
  const { kept } = await clean(root, { installs: true });
  expect(kept).toHaveLength(2);
  expect((await readdir(join(root, ".output"))).toSorted()).toEqual(["chrome-mv3.pem", "keys"]);
});
