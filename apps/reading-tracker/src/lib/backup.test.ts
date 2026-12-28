import { describe, expect, test } from "bun:test";
import {
  backupFileName,
  createBackup,
  MAX_BACKUP_BYTES,
  parseBackup,
  readBackup,
  summarizeImport,
} from "./backup";
import { applyCommand } from "./commands";
import { EMPTY_LIBRARY, type Library } from "./model";
import { settings } from "./storage";
import { makeSite, makeSource, makeWork } from "./test-utils";

const library: Library = {
  ...EMPTY_LIBRARY,
  works: {
    a: makeWork({
      id: "a",
      title: "A",
      altTitles: ["Alpha", "Un"],
      tags: ["roman"],
      readThrough: 3,
    }),
    b: makeWork({ id: "b", title: "B", sources: [makeSource({ key: "/b" })], extra: [4, 6] }),
  },
  tags: [{ value: "roman", label: "Roman" }],
  sites: [makeSite()],
};
const now = new Date(2026, 2, 7, 12);
const backup = createBackup(library, settings.fallback, now);

describe("parseBackup", () => {
  test("reads back what was exported", () => {
    expect(parseBackup(JSON.stringify(backup))).toEqual({ ok: true, backup });
  });

  test("reads a file written before the authors and the ratings existed", () => {
    const work = makeWork({ id: "a", title: "A" });
    const { authors: _a, rating: _r, favorite: _f, ratingAsked: _q, ...old } = work;
    const file = { ...backup, library: { ...library, works: { a: old } } };
    const parsed = parseBackup(JSON.stringify(file));
    expect(parsed.ok && parsed.backup.library.works["a"]).toEqual(work);
  });

  test("explains why a file is refused", () => {
    const errorOf = (value: unknown) => {
      const parsed = parseBackup(typeof value === "string" ? value : JSON.stringify(value));
      return parsed.ok ? null : parsed.error;
    };
    expect(errorOf("hello")).toBe("notJson");
    expect(errorOf({ works: {} })).toBe("otherFile");
    expect(errorOf(null)).toBe("otherFile");
    expect(errorOf({ ...backup, version: 2, library: "?" })).toBe("newerVersion");
    expect(errorOf({ ...backup, library: { works: [] } })).toBe("damaged");
    const sites = [{ ...makeSite(), origins: ["nowhere"] }];
    expect(errorOf({ ...backup, library: { ...library, sites } })).toBe("damaged");
  });

  test("refuses addresses that are not web pages", () => {
    const work = makeWork({ sources: [makeSource({ url: "javascript:alert(1)" })] });
    const file = { ...backup, library: { ...library, works: { work } } };
    expect(parseBackup(JSON.stringify(file)).ok).toBe(false);
  });

  test("ignores unreadable settings", () => {
    const parsed = parseBackup(JSON.stringify({ ...backup, settings: { theme: "pink" } }));
    expect(parsed.ok && parsed.backup.settings).toBeNull();
  });
});

test("readBackup refuses a huge file without reading it", async () => {
  const file = { size: MAX_BACKUP_BYTES + 1, text: () => Promise.reject(new Error("read")) };
  expect(await readBackup(file as unknown as Blob)).toEqual({ ok: false, error: "tooLarge" });
});

test("backupFileName uses the local date", () => {
  expect(backupFileName(now)).toBe("reading-tracker-2026-03-07.json");
});

describe("summarizeImport", () => {
  test("counts new and changed works", () => {
    const mine: Library = {
      ...EMPTY_LIBRARY,
      works: { a: makeWork({ id: "a", title: "A", readThrough: 1 }) },
    };
    expect(summarizeImport(mine, library)).toEqual({ works: 2, added: 1, updated: 1, sites: 1 });
  });

  test("importing the same file twice changes nothing", () => {
    const imported = applyCommand(
      EMPTY_LIBRARY,
      { type: "importLibrary", library, mode: "merge" },
      5,
    );
    expect(summarizeImport(imported, library)).toMatchObject({ added: 0, updated: 0 });
  });
});

test.each(["constructor", "other"])("refuses a work stored under a wrong id: %p", (key) => {
  const id = key === "other" ? "work" : key;
  const library = { ...EMPTY_LIBRARY, works: { [key]: makeWork({ id }) } };
  const text = JSON.stringify(createBackup(library, settings.fallback, now));
  expect(parseBackup(text)).toEqual({ ok: false, error: "damaged" });
});
