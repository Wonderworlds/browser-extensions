import { describe, expect, test } from "bun:test";
import { progressPercent, resumeLabel } from "@/components/work-text";
import { ALL_TYPES } from "@/entrypoints/options/route";
import { EMPTY_LIBRARY, type Library, type Work } from "@/lib/model";
import type { PanelView } from "@/lib/storage";
import { makeSite, makeWork } from "@/lib/test-utils";
import { countFilters, defaultView, rowOf, typeTabs, viewOf, worksOfPanel } from "./panel-list";

const position = (over: Partial<NonNullable<Work["position"]>> = {}) => ({
  chapter: 12,
  page: 9,
  pages: 20,
  ratio: 0.4,
  url: "https://a.test/w/12",
  siteId: "site",
  at: 1,
  ...over,
});

function libraryOf(...works: Work[]): Library {
  return {
    ...EMPTY_LIBRARY,
    works: Object.fromEntries(works.map((work) => [work.id, work])),
    sites: [makeSite()],
    sagas: [{ id: "tides", title: "Cycle des Marées" }],
  };
}
const subOf = (work: Work) => rowOf(work).sub;

describe("rows", () => {
  test("describe the progress", () => {
    expect(subOf(makeWork({ readThrough: 11, total: 48, position: position() }))).toBe(
      "Ch. 12, page 9 sur 20",
    );
    expect(subOf(makeWork({ readThrough: 7, total: 12 }))).toBe("Ch. 8 à lire, sur 12");
    expect(subOf(makeWork({ readThrough: 12, total: 12 }))).toBe("Ch. 12 lu");
    expect(subOf(makeWork({ state: "todo", total: 30 }))).toBe("30 chapitres");
    expect(subOf(makeWork({ state: "todo", sources: [] }))).toBe("À commencer");
    expect(subOf(makeWork({ state: "done", readThrough: 22 }))).toBe("22 chapitres lus");
  });

  test("show the percentage read in a text without pages", () => {
    const text = position({ page: 0, pages: 0, ratio: 0.42 });
    expect(subOf(makeWork({ readThrough: 11, position: text }))).toContain("42");
  });

  test("name what the play button opens", () => {
    expect(resumeLabel(makeWork({ readThrough: 11, position: position() }))).toBe(
      "Reprendre à la page 9",
    );
    expect(resumeLabel(makeWork({ readThrough: 7, total: 12 }))).toBe("Lire le chapitre 8");
    expect(resumeLabel(makeWork({ readThrough: 12, total: 12 }))).toBe("Rouvrir le chapitre 12");
    expect(resumeLabel(makeWork())).toBe("Commencer");
    expect(resumeLabel(makeWork({ sources: [] }))).toBeNull();
  });

  test("measure the progress", () => {
    expect(progressPercent(makeWork({ readThrough: 5, total: 10 }))).toBe(50);
    expect(progressPercent(makeWork({ readThrough: 5 }))).toBeNull();
    expect(progressPercent(makeWork({ state: "done", readThrough: 5, total: 10 }))).toBe(100);
  });
});

describe("list", () => {
  const types = [
    { id: "manga", name: "Manga" },
    { id: "novel", name: "Novel" },
  ];
  const library: Library = {
    ...libraryOf(
      makeWork({ id: "old", title: "Old", typeId: "manga", lastReadAt: 1 }),
      makeWork({ id: "recent", title: "Recent", typeId: "novel", lastReadAt: 5, tags: ["dark"] }),
      makeWork({ id: "todo", title: "Todo", typeId: "manga", state: "todo" }),
      makeWork({ id: "done", title: "Done", typeId: "manga", state: "done", favorite: true }),
      makeWork({ id: "paused", title: "Paused", typeId: "manga", state: "paused" }),
    ),
    types,
    tags: [{ value: "dark", label: "Dark" }],
  };
  const view = defaultView("main");
  const idsOf = (change: Partial<PanelView>, query = "") =>
    worksOfPanel(library, { ...view, ...change }, query).map(({ id }) => id);

  test("shows what is read these days, last read first", () => {
    expect(idsOf({})).toEqual(["recent", "old", "todo"]);
    expect(idsOf({ tab: "manga" })).toEqual(["old", "todo"]);
  });

  test("a filter or a search looks at every state", () => {
    expect(idsOf({ favorites: true })).toEqual(["done"]);
    expect(idsOf({ groups: ["paused"] })).toEqual(["paused"]);
    expect(idsOf({ tags: ["dark"] })).toEqual(["recent"]);
    expect(idsOf({ favorites: true }, "paus")).toEqual(["paused"]);
  });

  test("excluding a tag only takes works away", () => {
    expect(idsOf({ excluded: ["dark"] })).toEqual(["old", "todo"]);
  });

  test("types are offered when there are several", () => {
    expect(typeTabs(library).map(({ id }) => id)).toEqual([ALL_TYPES, "manga", "novel"]);
    expect(typeTabs(libraryOf(makeWork()))).toEqual([]);
  });

  test("the stored choices belong to one list, without what was deleted", () => {
    const stored = { ...view, tab: "novel", tags: ["dark", "gone"], favorites: true };
    expect(viewOf(stored, "main", library)).toEqual({ ...stored, tags: ["dark"] });
    expect(viewOf(stored, "evening", library)).toEqual(defaultView("evening"));
    expect(viewOf({ ...stored, tab: "gone" }, "main", library).tab).toBe(ALL_TYPES);
    expect(countFilters(stored)).toBe(3);
  });
});
