import { describe, expect, test } from "bun:test";
import { EMPTY_LIBRARY, type Library, type Work } from "@/lib/model";
import { makeWork } from "@/lib/test-utils";
import { PAGE_SIZE } from "./library-view";
import { columnsIn } from "./use-library-view";
import {
  countGroups,
  findPlace,
  pagesOf,
  rangeOf,
  type Section,
  sectionResume,
  sectionsOf,
  worksOfPage,
} from "./work-sections";

const inSaga = (id: string, saga: string, volume: number | null, over: Partial<Work> = {}) =>
  makeWork({ id, title: id, saga: { id: saga, volume }, ...over });
const libraryOf = (works: Work[]): Library => ({
  ...EMPTY_LIBRARY,
  works: Object.fromEntries(works.map((work) => [work.id, work])),
  sagas: [
    { id: "tides", title: "Tides" },
    { id: "iron", title: "Iron" },
  ],
});
const shape = (sections: readonly Section[]) =>
  sections.map(({ title, works, total }) => [title, works.map((work) => work.id).join(" "), total]);

describe("sections of the sagas", () => {
  const works = [
    makeWork({ id: "alone" }),
    inSaga("t2", "tides", 2),
    inSaga("i1", "iron", 1),
    inSaga("t?", "tides", null),
    inSaga("t1", "tides", 1),
    inSaga("i2", "iron", 2),
  ];

  test("a saga stands where its first work is, by volume; the others are last", () => {
    expect(shape(sectionsOf(works, libraryOf(works), "saga"))).toEqual([
      ["Tides", "t1 t2 t?", 3],
      ["Iron", "i1 i2", 2],
      [null, "alone", 1],
    ]);
  });

  test("a filter hides works of a saga, not the saga", () => {
    const shown = works.filter((work) => work.id === "t2");
    expect(shape(sectionsOf(shown, libraryOf(works), "saga"))).toEqual([["Tides", "t2", 3]]);
  });

  test("a saga with one known work, or unknown, is not a section", () => {
    const few = [inSaga("t1", "tides", 1), inSaga("x1", "gone", 1), inSaga("x2", "gone", 2)];
    expect(shape(sectionsOf(few, libraryOf(few), "saga"))).toEqual([[null, "t1 x1 x2", 3]]);
    expect(sectionsOf([], libraryOf(few), "saga")).toEqual([]);
  });
});

describe("sections of the authors", () => {
  const by = (id: string, authors: string[] | null, lastReadAt: number | null) =>
    makeWork({ id, title: id, authors, lastReadAt });
  const works = [
    by("r1", ["Rui"], 1),
    by("both", ["Mara", "RUI"], 5),
    by("alone", ["Tomo"], 9),
    by("m1", ["Mara"], 8),
    by("none", null, 7),
  ];

  test("in the order given, each one by last reading; a work is with each of its authors", () => {
    expect(shape(sectionsOf(works, libraryOf(works), "author"))).toEqual([
      ["Rui", "both r1", 2],
      ["Mara", "m1 both", 2],
      [null, "alone none", 2],
    ]);
    expect(countGroups(libraryOf(works), "author")).toBe(2);
    expect(countGroups(libraryOf(works), "none")).toBe(0);
  });

  test("not grouped: a single section, in the order given", () => {
    expect(shape(sectionsOf(works, libraryOf(works), "none"))).toEqual([
      [null, "r1 both alone m1 none", 5],
    ]);
  });

  test("a work of two sections counts once, and opens in the one wanted", () => {
    const pages = sectionsOf(works, libraryOf(works), "author").map((section) => [section]);
    expect([0, 1, 2].map((page) => rangeOf(pages, page))).toEqual([
      { start: 0, count: 2 },
      { start: 2, count: 1 },
      { start: 3, count: 2 },
    ]);
    expect(findPlace(pages, { id: "both", key: "mara" })).toEqual({
      id: "both",
      key: "mara",
      page: 1,
    });
    expect(findPlace(pages, { id: "both", key: "gone" })?.key).toBe("rui");
    expect(findPlace(pages, { id: "gone", key: null })).toBeNull();
    expect(findPlace(pages, null)).toBeNull();
  });
});

describe("pagesOf", () => {
  const section = (count: number, saga: string | null): Section => ({
    key: saga ?? "",
    title: saga,
    works: Array.from({ length: count }, (_, at) => makeWork({ id: `${saga}${at}` })),
    total: count,
  });
  const counts = (sections: Section[]) =>
    pagesOf(sections).map((page) => page.map(({ works }) => works.length));

  test("cuts the works without a saga, and keeps an empty page", () => {
    expect(counts([])).toEqual([[]]);
    expect(counts([section(PAGE_SIZE, null)])).toEqual([[PAGE_SIZE]]);
    expect(counts([section(PAGE_SIZE + 1, null)])).toEqual([[PAGE_SIZE], [1]]);
  });

  test("never cuts a saga, even longer than a page", () => {
    expect(counts([section(12, "a"), section(12, "b"), section(10, null)])).toEqual([
      [12],
      [12, 8],
      [2],
    ]);
    expect(counts([section(30, "a"), section(3, null)])).toEqual([[30], [3]]);
  });

  test("keeps every work, in order", () => {
    const sections = [section(7, "a"), section(18, "b"), section(45, null)];
    expect(pagesOf(sections).flatMap(worksOfPage)).toEqual(sections.flatMap((one) => one.works));
  });
});

describe("sectionResume", () => {
  test("the last one being read, else the next volume to read", () => {
    const old = inSaga("old", "tides", 1, { state: "reading", readThrough: 1, lastReadAt: 1 });
    const recent = inSaga("recent", "tides", 3, {
      state: "reading",
      readThrough: 1,
      lastReadAt: 9,
    });
    const second = inSaga("second", "tides", 2, { state: "todo", readThrough: 0 });
    const third = inSaga("third", "tides", 3, { state: "todo", readThrough: 0 });
    expect(sectionResume([old, recent, second])?.id).toBe("recent");
    expect(sectionResume([second, third])?.id).toBe("second");
  });

  test("nothing when all is read, or when no address is known", () => {
    expect(sectionResume([inSaga("done", "tides", 1, { state: "done" })])).toBeNull();
    expect(sectionResume([inSaga("todo", "tides", 1, { state: "todo", sources: [] })])).toBeNull();
  });
});

test("cards that fit in a width", () => {
  expect([0, 300, 459, 460, 960, 5000].map(columnsIn)).toEqual([1, 1, 1, 2, 4, 6]);
});
