import { describe, expect, test } from "bun:test";
import { applyCommand } from "@/lib/commands";
import { EMPTY_LIBRARY, type Library, type ScannedWork, type Work } from "@/lib/model";
import { makeSite, makeSource, makeWork } from "@/lib/test-utils";
import {
  buildReview,
  type ImportList,
  importedLibrary,
  mergeLists,
  OWN,
  reviewNote,
  SKIP,
} from "./import-review";

const scanned = (key: string, over: Partial<ScannedWork> = {}): ScannedWork => ({
  title: key,
  key,
  url: `https://a.test/${key}`,
  cover: null,
  read: null,
  total: null,
  authors: [],
  state: null,
  ...over,
});
const list = (works: ScannedWork[], over: Partial<ImportList> = {}): ImportList => ({
  name: "Reading",
  state: "reading",
  destination: "reading",
  siteId: "site",
  works,
  ...over,
});
const libraryOf = (...works: Work[]): Library => ({
  ...EMPTY_LIBRARY,
  works: Object.fromEntries(works.map((work) => [work.id, work])),
});
const importInto = (library: Library, lists: ImportList[]) =>
  applyCommand(
    library,
    {
      type: "importLibrary",
      mode: "merge",
      library: importedLibrary(buildReview(library, lists), 100, undefined, () => "new"),
    },
    100,
  );

test("adds up the lists of several analyses and keeps the chosen destination", () => {
  const first = mergeLists([], [{ name: "A", state: "todo", works: [scanned("x")] }], "site");
  const chosen = first.map((item) => ({ ...item, destination: SKIP }) as const);
  const next = mergeLists(
    chosen,
    [
      { name: "A", state: "todo", works: [scanned("x"), scanned("y")] },
      { name: "B", state: "done", works: [scanned("z")] },
      { name: "Empty", state: "todo", works: [] },
    ],
    "site",
  );
  expect(next.map((item) => [item.name, item.destination, item.works.length])).toEqual([
    ["A", SKIP, 2],
    ["B", "done", 1],
  ]);
});

describe("review", () => {
  test("lists a work once and leaves out the skipped lists", () => {
    const items = buildReview(EMPTY_LIBRARY, [
      list([scanned("x"), scanned("y")]),
      list([scanned("x")], { name: "Favourites" }),
      list([scanned("z")], { name: "Dropped", destination: SKIP }),
    ]);
    expect(items.map((item) => item.scanned.key)).toEqual(["x", "y"]);
  });

  test("recognises the works by address, then by title", () => {
    const library = libraryOf(
      makeWork({ id: "linked", title: "Renamed", sources: [makeSource({ key: "x" })] }),
      makeWork({ id: "elsewhere", title: "Brume de fer", sources: [makeSource({ siteId: "b" })] }),
    );
    const items = buildReview(library, [
      list([scanned("x"), scanned("y", { title: "BRUME DE FER" }), scanned("z")]),
    ]);
    expect(items.map((item) => [item.existing?.id, item.link])).toEqual([
      ["linked", false],
      ["elsewhere", true],
      [undefined, false],
    ]);
  });

  test("does not confuse two works of the same site with the same title", () => {
    const library = libraryOf(makeWork({ title: "Same", sources: [makeSource({ key: "novel" })] }));
    const [item] = buildReview(library, [list([scanned("manga", { title: "Same" })])]);
    expect(item?.existing).toBeNull();
  });

  test("tells what happens to the progress", () => {
    const library = libraryOf(makeWork({ readThrough: 8, sources: [makeSource({ key: "x" })] }));
    const note = (work: ScannedWork) => {
      const [item] = buildReview(library, [list([work])]);
      return item && reviewNote(item).text;
    };
    expect(note(scanned("x", { read: 5 }))).toBe("Déjà suivie, on garde le ch. 8");
    expect(note(scanned("x", { read: 9 }))).toBe("Déjà suivie, avance au ch. 9");
    expect(note(scanned("n", { read: 21, total: 64 }))).toBe("21 / 64 · En cours");
    expect(note(scanned("n", { total: 64 }))).toBe("Avancement inconnu · En cours");
  });
});

describe("status of each work", () => {
  const works = [scanned("x", { state: "done", total: 9 }), scanned("y")];

  test("is kept by default, unless the user chooses one for the list", () => {
    const [found] = mergeLists([], [{ name: "A", state: "reading", works }], "site");
    expect(found?.destination).toBe(OWN);
    const statesOf = (over: Partial<ImportList>) =>
      buildReview(EMPTY_LIBRARY, [list(works, over)]).map((item) => item.state);
    expect(statesOf({ destination: OWN })).toEqual(["done", "reading"]);
    expect(statesOf({ destination: "paused" })).toEqual(["paused", "paused"]);
  });

  test("a second page brings it, but does not change a choice", () => {
    const first = mergeLists([], [{ name: "A", state: "reading", works: [scanned("z")] }], "site");
    const more = [{ name: "A", state: "reading" as const, works }];
    expect(mergeLists(first, more, "site")[0]?.destination).toBe(OWN);
    const chosen = first.map((item) => ({ ...item, destination: "todo" as const }));
    expect(mergeLists(chosen, more, "site")[0]?.destination).toBe("todo");
  });
});

describe("import", () => {
  test("keeps the authors of the list, but not over the known ones", () => {
    const lists = [list([scanned("x", { title: "Work", authors: ["Mara Voss"] })])];
    expect(importInto(EMPTY_LIBRARY, lists).works["new"]?.authors).toEqual(["Mara Voss"]);
    const into = (authors: string[] | null) =>
      importInto(libraryOf(makeWork({ authors, sources: [makeSource({ key: "x" })] })), lists);
    expect(into(null).works["work"]?.authors).toEqual(["Mara Voss"]);
    expect(into(["Rui Senda"]).works["work"]?.authors).toEqual(["Rui Senda"]);
    expect(into([]).works["work"]?.authors).toEqual([]);
    expect(importInto(EMPTY_LIBRARY, [list([scanned("x")])]).works["new"]?.authors).toBeNull();
  });

  test("creates the new works", () => {
    const library = importInto(EMPTY_LIBRARY, [
      list([scanned("x", { total: 36 })], { destination: "done" }),
    ]);
    expect(library.works["new"]).toMatchObject({
      title: "x",
      state: "done",
      readThrough: 36,
      sources: [{ siteId: "site", key: "x", complete: false }],
    });
  });

  test("updates a known work without lowering or losing anything", () => {
    const known = makeWork({
      state: "paused",
      readThrough: 8,
      extra: [10],
      note: "mine",
      history: [{ chapter: 8, at: 5 }],
      sources: [makeSource({ siteId: "b" })],
    });
    const lower = importInto(libraryOf(known), [
      list([scanned("x", { title: "Work", read: 9, total: 20 })]),
    ]);
    expect(Object.keys(lower.works)).toEqual(["work"]);
    expect(lower.works["work"]).toMatchObject({
      state: "paused",
      readThrough: 8,
      extra: [10],
      total: 20,
      note: "mine",
      history: [{ chapter: 8, at: 5 }],
      createdAt: 1,
    });
    expect(lower.works["work"]?.sources.map((source) => source.siteId).sort()).toEqual([
      "b",
      "site",
    ]);
    const further = importInto(libraryOf(known), [
      list([scanned("x", { title: "Work", read: 12 })]),
    ]);
    expect(further.works["work"]).toMatchObject({ readThrough: 12, extra: [] });
  });

  test("reads the numbers of a site that counts differently", () => {
    const known = makeWork({ readThrough: 8, sources: [makeSource({ key: "x", offset: 20 })] });
    const library = importInto(libraryOf(known), [list([scanned("x", { read: 29, total: 40 })])]);
    expect(library.works["work"]).toMatchObject({ readThrough: 9, total: 20 });
  });
});

test("a title followed in another type is imported as another version of it", () => {
  const manga = makeWork({ id: "m", title: "Iron Mist", typeId: "manga", readThrough: 9 });
  const library = { ...libraryOf(manga), sites: [makeSite({ typeId: "novel" })] };
  const lists = [list([scanned("iron", { title: "Iron Mist", read: 30 })])];
  const [item] = buildReview(library, lists);
  expect(item).toMatchObject({ existing: null, versionOf: { id: "m" } });
  const { works } = importInto(library, lists);
  expect(works["m"]).toMatchObject({ readThrough: 9, typeId: "manga", familyId: "new" });
  expect(works["new"]).toMatchObject({ readThrough: 30, typeId: "novel", familyId: "new" });
});
