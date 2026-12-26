import "@/components/test-i18n";
import { describe, expect, test } from "bun:test";
import { progressPercent, resumeLabel } from "@/components/work-text";
import { EMPTY_LIBRARY, type Library, type Work } from "@/lib/model";
import { makeSite, makeSource, makeWork } from "@/lib/test-utils";
import { buildUnits, lastReadWork } from "./units";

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
const subOf = (work: Work) => buildUnits(libraryOf(work)).at(0)?.row.sub;

describe("rows", () => {
  test("describe the progress and the site", () => {
    expect(subOf(makeWork({ readThrough: 11, total: 48, position: position() }))).toBe(
      "Ch. 12, page 9 sur 20 · a.test",
    );
    expect(subOf(makeWork({ readThrough: 7, total: 12 }))).toBe("Ch. 8 à lire, sur 12 · a.test");
    expect(subOf(makeWork({ readThrough: 12, total: 12 }))).toBe("Ch. 12 lu · a.test");
    expect(subOf(makeWork({ state: "todo", total: 30 }))).toBe("30 chapitres · a.test");
    expect(subOf(makeWork({ state: "todo", sources: [] }))).toBe("À commencer");
    expect(subOf(makeWork({ state: "done", readThrough: 22 }))).toBe("22 chapitres lus · a.test");
  });

  test("count the sites of a work read on several ones", () => {
    const sources = [makeSource(), makeSource({ siteId: "other" })];
    expect(subOf(makeWork({ sources, readThrough: 1 }))).toBe("Ch. 2 à lire · 2 sites");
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

describe("sagas", () => {
  const volume = (n: number, over: Partial<Work>) =>
    makeWork({ id: `v${n}`, title: `V${n}`, total: 10, saga: { id: "tides", volume: n }, ...over });

  test("stand where their next volume is, in one line", () => {
    const units = buildUnits(
      libraryOf(
        makeWork({ id: "alone", lastReadAt: 5 }),
        volume(3, { state: "todo" }),
        volume(1, { state: "done", readThrough: 10, lastReadAt: 9 }),
        volume(2, { state: "todo" }),
      ),
    );
    expect(units.map((unit) => unit.key)).toEqual(["saga tides", "alone"]);
    expect(units[0]).toMatchObject({
      group: "reading", // The first volume is read: the saga is started.
      row: { id: "v2", title: "Cycle des Marées", sub: "3 tomes, 1 lu · Tome 2", percent: 33 },
    });
    expect(units[0]?.volumes.map((row) => row.title)).toEqual(["1. V1", "2. V2", "3. V3"]);
  });

  test("with one known work are displayed as this work", () => {
    expect(buildUnits(libraryOf(volume(1, {}))).at(0)).toMatchObject({ key: "v1", volumes: [] });
  });
});

test("the last reading is the most recent work that is not finished", () => {
  const library = libraryOf(
    makeWork({ id: "old", lastReadAt: 1 }),
    makeWork({ id: "recent", lastReadAt: 5 }),
    makeWork({ id: "done", state: "done", lastReadAt: 9 }),
    makeWork({ id: "never" }),
  );
  expect(lastReadWork(library)?.id).toBe("recent");
  expect(lastReadWork(EMPTY_LIBRARY)).toBeNull();
});
