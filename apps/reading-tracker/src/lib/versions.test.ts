import { describe, expect, test } from "bun:test";
import { applyCommand, applyUndo, type Command, undoOf } from "./commands";
import { matchesForType, suggestVersions } from "./match";
import { EMPTY_LIBRARY, type Library, type Work, workSchema } from "./model";
import { moveWorks, separatedVersions } from "./move";
import { makeSource, makeWork } from "./test-utils";
import { hasOtherType, versionsOf } from "./versions";

const libraryOf = (...works: Work[]): Library => ({
  ...EMPTY_LIBRARY,
  works: Object.fromEntries(works.map((work) => [work.id, work])),
});
const manga = makeWork({ id: "m", title: "Iron Mist", typeId: "manga", readThrough: 9, rating: 4 });
const novel = makeWork({ id: "n", title: "Iron Mist", typeId: "novel" });
const comic = makeWork({
  id: "c",
  title: "Iron Mist",
  typeId: "webtoon",
  sources: [makeSource({ key: "/comic" })],
});
const run = (library: Library, ...commands: Command[]) =>
  commands.reduce((current, command) => applyCommand(current, command, 50), library);
const link = (id: string, otherId: string, newId = `${id}${otherId}`): Command => ({
  type: "linkVersions",
  id,
  otherId,
  newId,
});
const idsOf = (library: Library, id: string) => {
  const work = library.works[id];
  return work ? versionsOf(library, work).map((item) => item.id) : null;
};

test("a work saved before the versions has none", () => {
  const { familyId: _, ...old } = manga;
  expect(workSchema.parse(old).familyId).toBeNull();
});

describe("links", () => {
  test("two groups become one", () => {
    const other = makeWork({ id: "o" });
    const library = run(
      libraryOf(manga, novel, comic, other),
      link("m", "n"),
      link("c", "o"),
      link("n", "c"),
    );
    expect(idsOf(library, "m")).toHaveLength(3);
    expect(idsOf(library, "o")).toHaveLength(3);
  });

  test("an unknown work, or the work itself, changes nothing", () => {
    const library = libraryOf(manga, novel);
    expect(run(library, link("m", "zz"))).toBe(library);
    expect(run(library, link("m", "m"))).toBe(library);
  });

  test("the last pair unlinked leaves no group; undone, both come back", () => {
    const linked = run(libraryOf(manga, novel), link("m", "n"));
    const apart = run(linked, { type: "unlinkVersion", id: "n" });
    expect([apart.works["m"]?.familyId, apart.works["n"]?.familyId]).toEqual([null, null]);
    expect(idsOf(applyUndo(apart, undoOf(linked, apart)), "m")).toEqual(["n"]);
  });

  test("one of three leaves the two others together", () => {
    const linked = run(libraryOf(manga, novel, comic), link("m", "n"), link("m", "c"));
    const apart = run(linked, { type: "unlinkVersion", id: "m" });
    expect([idsOf(apart, "m"), idsOf(apart, "n")]).toEqual([[], ["c"]]);
  });

  test("a new version starts from nothing, with what describes the work", () => {
    const library = run(libraryOf(manga), {
      type: "addVersion",
      id: "m",
      newId: "x",
      typeId: "novel",
    });
    expect(library.works["x"]).toMatchObject({
      title: "Iron Mist",
      typeId: "novel",
      state: "todo",
      readThrough: 0,
      rating: null,
      sources: [],
    });
    expect(idsOf(library, "x")).toEqual(["m"]);
  });

  test("groups made apart in two browsers become one with an import", () => {
    const mine = run(libraryOf(manga, novel), link("m", "n", "here"));
    const file = run(libraryOf(manga, comic), link("m", "c", "there"));
    const merged = run(mine, { type: "importLibrary", mode: "merge", library: file });
    expect(idsOf(merged, "m")?.toSorted()).toEqual(["c", "n"]);
  });
});

describe("another list", () => {
  const linked = run(libraryOf(manga, novel), link("m", "n"));

  test("a version that leaves alone is not linked any more", () => {
    expect(separatedVersions(linked, ["n"]).map((work) => work.id)).toEqual(["n"]);
    const moved = moveWorks(linked, EMPTY_LIBRARY, ["n"], 60);
    expect(moved?.from.works["m"]?.familyId).toBeNull();
    expect(moved?.to.works["n"]?.familyId).toBeNull();
  });

  test("versions that leave together stay linked", () => {
    expect(separatedVersions(linked, ["m", "n"])).toEqual([]);
    const moved = moveWorks(linked, EMPTY_LIBRARY, ["m", "n"], 60);
    expect(moved && idsOf(moved.to, "m")).toEqual(["n"]);
  });
});

describe("types", () => {
  const library = libraryOf(manga, novel);
  const found = [manga, novel].map((work) => ({ work, reason: "title" as const }));
  const matched = (typeId: string | null, given = found) =>
    matchesForType(library, given, typeId).map(({ work }) => work.id);

  test("an unknown type is not another type", () => {
    expect(hasOtherType(library, manga, "novel")).toBe(true);
    expect(hasOtherType(library, manga, null)).toBe(false);
    expect(hasOtherType(library, manga, "gone")).toBe(false);
  });

  test("the work of the type of the page wins; otherwise one of the others is asked about", () => {
    expect(matched("novel")).toEqual(["n"]);
    expect(matched(null)).toEqual(["m", "n"]);
    expect(matched("webtoon")).toEqual(["m"]);
  });

  test("suggests near titles, then the same author, never a known version", () => {
    const works = [
      { ...manga, authors: ["Mara Voss"], familyId: "f" },
      { ...novel, familyId: "f" },
      { ...comic, title: "Iron Mist: Origins" },
      makeWork({ id: "a", title: "Red Sand", authors: ["mara voss"] }),
      makeWork({ id: "z", title: "Unrelated" }),
    ];
    const all = libraryOf(...works);
    const ids = suggestVersions(all, all.works["m"] ?? manga).map((work) => work.id);
    expect(ids).toEqual(["c", "a"]);
  });
});
