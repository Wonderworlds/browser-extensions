import { describe, expect, test } from "bun:test";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { z } from "zod";
import { defineValidatedItem, parseOrFallback } from "./storage";

const schema = z.object({ enabled: z.boolean(), count: z.number().int() });
const fallback = { enabled: true, count: 0 };

describe("parseOrFallback", () => {
  test("returns parsed value when valid", () => {
    expect(parseOrFallback(schema, { enabled: false, count: 2 }, fallback)).toEqual({
      enabled: false,
      count: 2,
    });
  });

  test("returns fallback for missing or invalid values", () => {
    expect(parseOrFallback(schema, null, fallback)).toBe(fallback);
    expect(parseOrFallback(schema, { enabled: "yes" }, fallback)).toBe(fallback);
  });
});

describe("defineValidatedItem", () => {
  test("round-trips a valid value", async () => {
    const item = defineValidatedItem("local:settings", { schema, fallback });
    expect(await item.getValue()).toEqual(fallback);
    await item.setValue({ enabled: false, count: 3 });
    expect(await item.getValue()).toEqual({ enabled: false, count: 3 });
  });

  test("refuses to write an invalid value", async () => {
    const item = defineValidatedItem("local:settings", { schema, fallback });
    // @ts-expect-error -- deliberately wrong shape
    await expect(item.setValue({ enabled: 1 })).rejects.toThrow();
  });

  test("ignores corrupted stored data", async () => {
    await fakeBrowser.storage.local.set({ settings: { enabled: "corrupted" } });
    const item = defineValidatedItem("local:settings", { schema, fallback });
    expect(await item.getValue()).toEqual(fallback);
  });

  test("runs migrations up to the current version", async () => {
    await fakeBrowser.storage.local.set({ prefs: { on: false }, prefs$: { v: 1 } });
    const item = defineValidatedItem("local:prefs", {
      schema: z.object({ enabled: z.boolean() }),
      fallback: { enabled: true },
      version: 2,
      migrations: { 2: (old) => ({ enabled: (old as { on: boolean }).on }) },
    });
    await item.raw.migrate();
    expect(await item.getValue()).toEqual({ enabled: false });
  });
});
