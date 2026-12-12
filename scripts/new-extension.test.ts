import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createExtension, toDisplayName, validateName } from "./new-extension";

describe("validateName", () => {
  test("accepts kebab-case", () => {
    expect(() => validateName("tab-manager2")).not.toThrow();
  });

  test.each(["Tab", "tab_manager", "-tab", "tab-", "1tab", ""])("rejects %p", (name) => {
    expect(() => validateName(name)).toThrow(/kebab-case/);
  });
});

test("toDisplayName", () => {
  expect(toDisplayName("tab-manager")).toBe("Tab Manager");
});

describe("createExtension", () => {
  let appsDir: string;

  beforeEach(async () => {
    appsDir = await mkdtemp(join(tmpdir(), "new-extension-"));
  });
  afterEach(async () => {
    await rm(appsDir, { recursive: true, force: true });
  });

  test("copies and personalises the template", async () => {
    const target = await createExtension({
      name: "tab-manager",
      appsDir,
      description: "Tame tabs.",
    });

    const pkg = await Bun.file(join(target, "package.json")).json();
    expect(pkg.name).toBe("@apps/tab-manager");
    expect(pkg.description).toBe("Tame tabs.");

    const messages = await Bun.file(join(target, "public/_locales/en/messages.json")).json();
    expect(messages.extName.message).toBe("Tab Manager");
    expect(messages.extDescription.message).toBe("Tame tabs.");

    const content = await Bun.file(join(target, "src/entrypoints/content/index.tsx")).text();
    expect(content).toContain('name: "tab-manager-widget"');

    const readme = await Bun.file(join(target, "README.md")).text();
    expect(readme.startsWith("# Tab Manager")).toBe(true);

    expect(await Bun.file(join(target, "public/icon/128.png")).exists()).toBe(true);
    expect(await Bun.file(join(target, "wxt.config.ts")).exists()).toBe(true);
    expect(await Bun.file(join(target, ".output/chrome-mv3/manifest.json")).exists()).toBe(false);
    expect(await Bun.file(join(target, "node_modules/.bin/wxt")).exists()).toBe(false);
  });

  test("refuses to overwrite an existing extension", async () => {
    await createExtension({ name: "dup", appsDir });
    await expect(createExtension({ name: "dup", appsDir })).rejects.toThrow(/already exists/);
  });
});
