import { describe, expect, test } from "bun:test";
import { EMPTY_LIBRARY } from "@/lib/model";
import type { Picked } from "@/lib/tab-state";
import { makeAnalysis, makeSite, makeSource, makeWork } from "@/lib/test-utils";
import { chaptersBefore, otherSource, pageHost, sharedIdName, siteName, siteNumber } from "./facts";
import { parseChapter, parseFields, shouldSavePick } from "./form";

const picked = (over: Partial<Picked>): Picked => ({
  target: "title",
  selector: "h1",
  text: "Iron Mist ",
  image: null,
  number: null,
  at: 1,
  ...over,
});

describe("form", () => {
  test("parseChapter accepts decimals with a comma, refuses the rest", () => {
    expect(parseChapter(" 10,5 ")).toBe(10.5);
    expect(parseChapter("")).toBeNull();
    expect(parseChapter("12a")).toBe("invalid");
    expect(parseChapter("-1")).toBe("invalid");
  });

  test("parseFields names the first wrong field", () => {
    const good = { title: " A ", chapter: "3", total: "", cover: "" };
    expect(parseFields(good)).toEqual({
      ok: true,
      values: { title: "A", chapter: 3, total: null, cover: null },
    });
    expect(parseFields({ ...good, title: " " })).toEqual({ ok: false, error: "title" });
    expect(parseFields({ ...good, total: "x" })).toEqual({ ok: false, error: "total" });
    expect(parseFields({ ...good, cover: "javascript:1" })).toEqual({ ok: false, error: "cover" });
  });

  test("a targeted element is saved only while its value is kept", () => {
    expect(shouldSavePick(picked({}), { title: "Iron Mist" })).toBe(true);
    expect(shouldSavePick(picked({}), { title: "Iron Mist 2" })).toBe(false);
    expect(shouldSavePick(picked({ target: "chapter", number: 8 }), { chapter: "8" })).toBe(true);
    expect(shouldSavePick(picked({ target: "total", number: 8 }), { total: "8" })).toBe(false);
    expect(shouldSavePick(null, { title: "" })).toBe(false);
  });
});

describe("facts", () => {
  const work = makeWork({
    externalIds: { anilist: "42" },
    sources: [
      makeSource({ siteId: "old", url: "https://old.test/w", lastReadAt: 5 }),
      makeSource({ siteId: "new", url: "https://new.test/w", offset: 100 }),
    ],
  });

  test("chaptersBefore counts whole chapters", () => {
    expect([null, 0, 1, 2, 10.5].map(chaptersBefore)).toEqual([0, 0, 0, 1, 10]);
  });

  test("finds the site read before this one", () => {
    const other = otherSource(work, "new");
    expect(other?.siteId).toBe("old");
    const library = { ...EMPTY_LIBRARY, sites: [makeSite({ id: "old", name: "Old" })] };
    expect(other && siteName(library, other)).toBe("Old");
    expect(other && siteName(EMPTY_LIBRARY, other)).toBe("old.test");
  });

  test("siteNumber applies the offset of the site", () => {
    expect(siteNumber(work, "new", 3)).toBe(103);
    expect(siteNumber(work, null, 3)).toBe(3);
  });

  test("names the shared identifier and the host", () => {
    expect(sharedIdName(work, makeAnalysis({ externalIds: { anilist: "42" } }))).toBe("AniList");
    expect(sharedIdName(work, makeAnalysis({ externalIds: { anilist: "1" } }))).toBeNull();
    expect(pageHost({ url: "about:blank", analysis: null })).toBe("");
    expect(pageHost({ url: "", analysis: makeAnalysis() })).toBe("a.test");
  });
});
