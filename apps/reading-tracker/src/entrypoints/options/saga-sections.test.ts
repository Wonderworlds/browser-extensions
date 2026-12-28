import { describe, expect, test } from "bun:test";
import { EMPTY_LIBRARY, type Library, type Work } from "@/lib/model";
import { makeWork } from "@/lib/test-utils";
import { PAGE_SIZE } from "./library-view";
import { pagesOf, type Section, sagaResume, sagaSections, worksOfPage } from "./saga-sections";
import { columnsIn } from "./use-library-view";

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
  sections.map(({ saga, works, total }) => [
    saga?.title ?? null,
    works.map((work) => work.id).join(" "),
    total,
  ]);

describe("sagaSections", () => {
  const works = [
    makeWork({ id: "alone" }),
    inSaga("t2", "tides", 2),
    inSaga("i1", "iron", 1),
    inSaga("t?", "tides", null),
    inSaga("t1", "tides", 1),
    inSaga("i2", "iron", 2),
  ];

  test("a saga stands where its first work is, by volume; the others are last", () => {
    expect(shape(sagaSections(works, libraryOf(works)))).toEqual([
      ["Tides", "t1 t2 t?", 3],
      ["Iron", "i1 i2", 2],
      [null, "alone", 1],
    ]);
  });

  test("a filter hides works of a saga, not the saga", () => {
    const shown = works.filter((work) => work.id === "t2");
    expect(shape(sagaSections(shown, libraryOf(works)))).toEqual([["Tides", "t2", 3]]);
  });

  test("a saga with one known work, or unknown, is not a section", () => {
    const few = [inSaga("t1", "tides", 1), inSaga("x1", "gone", 1), inSaga("x2", "gone", 2)];
    expect(shape(sagaSections(few, libraryOf(few)))).toEqual([[null, "t1 x1 x2", 3]]);
    expect(sagaSections([], libraryOf(few))).toEqual([]);
  });
});

describe("pagesOf", () => {
  const section = (count: number, saga: string | null): Section => ({
    saga: saga === null ? null : { id: saga, title: saga },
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

describe("sagaResume", () => {
  test("the last one being read, else the next volume to read", () => {
    const old = inSaga("old", "tides", 1, { state: "reading", readThrough: 1, lastReadAt: 1 });
    const recent = inSaga("recent", "tides", 3, {
      state: "reading",
      readThrough: 1,
      lastReadAt: 9,
    });
    const second = inSaga("second", "tides", 2, { state: "todo", readThrough: 0 });
    const third = inSaga("third", "tides", 3, { state: "todo", readThrough: 0 });
    expect(sagaResume([old, recent, second])?.id).toBe("recent");
    expect(sagaResume([third, second])?.id).toBe("second");
  });

  test("nothing when all is read, or when no address is known", () => {
    expect(sagaResume([inSaga("done", "tides", 1, { state: "done" })])).toBeNull();
    expect(sagaResume([inSaga("todo", "tides", 1, { state: "todo", sources: [] })])).toBeNull();
  });
});

test("cards that fit in a width", () => {
  expect([0, 300, 459, 460, 960, 5000].map(columnsIn)).toEqual([1, 1, 1, 2, 4, 6]);
});
