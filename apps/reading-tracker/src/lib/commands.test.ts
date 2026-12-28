import { describe, expect, test } from "bun:test";
import {
  applyCommand,
  applyUndo,
  type Command,
  commandSchema,
  undoOf,
  undoSchema,
} from "./commands";
import { DEFAULT_TYPES, EMPTY_LIBRARY, type Library, librarySchema, type Work } from "./model";
import { makeSite, makeSource, makeWork } from "./test-utils";

const withWorks = (...works: Work[]): Library => ({
  ...EMPTY_LIBRARY,
  sites: [makeSite()],
  works: Object.fromEntries(works.map((work) => [work.id, work])),
});
const run = (library: Library, ...commands: Command[]) =>
  commands.reduce((next, command) => applyCommand(next, command, 100), library);
const work = (library: Library, id = "work") => {
  const found = library.works[id];
  if (!found) {
    throw new Error(`no work ${id}`);
  }
  return found;
};

describe("tags", () => {
  const tag = (...add: string[]): Command => ({ type: "tagWorks", ids: ["work"], add, remove: [] });

  test("are unique by value: no whitespace, case or accent", () => {
    const library = run(withWorks(makeWork()), tag("Été  Froid"), tag("etefroid", "ÉTÉ FROID"));
    expect(library.tags).toEqual([{ value: "etefroid", label: "Été  Froid" }]);
    expect(work(library).tags).toEqual(["etefroid"]);
  });

  test("a blank label creates nothing", () => {
    const before = withWorks(makeWork());
    expect(run(before, tag("  "))).toBe(before);
  });

  test("renaming changes the label, or merges into the tag that has the value", () => {
    const library = run(withWorks(makeWork()), tag("Le soir", "Roman"));
    const label = run(library, { type: "renameTag", value: "lesoir", label: "LE SOIR" });
    expect(label.tags[0]).toEqual({ value: "lesoir", label: "LE SOIR" });
    const merged = run(library, { type: "renameTag", value: "lesoir", label: "roman" });
    expect(merged.tags).toEqual([{ value: "roman", label: "Roman" }]);
    expect(work(merged).tags).toEqual(["roman"]);
  });

  test("deleting several removes them from every work, and can be undone", () => {
    const before = run(withWorks(makeWork()), tag("Roman", "Soir", "SF"));
    const after = run(before, { type: "deleteTags", values: ["roman", "sf"] });
    expect(after.tags).toEqual([{ value: "soir", label: "Soir" }]);
    expect(work(after).tags).toEqual(["soir"]);
    expect(applyUndo(after, undoOf(before, after))).toEqual(before);
    expect(run(after, { type: "deleteTags", values: ["roman"] })).toBe(after);
  });
});

describe("reading", () => {
  const read = (...chapters: number[]): Command => ({ type: "readChapters", id: "work", chapters });

  test("starts the work, clears the position and keeps the dates", () => {
    const position = {
      chapter: 1,
      page: 2,
      pages: 9,
      ratio: 0.2,
      url: "https://a.test/w/1",
      siteId: "site",
    };
    const started = run(withWorks(makeWork({ state: "todo" })), {
      type: "setPosition",
      id: "work",
      position,
    });
    expect(work(started).state).toBe("reading");
    expect(work(started).sources[0]?.lastReadAt).toBe(100);
    const done = work(run(started, read(1)));
    expect(done.position).toBeNull();
    expect(done.history).toEqual([{ chapter: 1, at: 100 }]);
  });

  test("ends the work only when the site says it is complete", () => {
    const at = (complete: boolean) =>
      work(
        run(
          withWorks(makeWork({ readThrough: 11, total: 12, sources: [makeSource({ complete })] })),
          read(12),
        ),
      ).state;
    expect(at(true)).toBe("done");
    expect(at(false)).toBe("reading");
  });

  test("reading again changes nothing", () => {
    const before = withWorks(makeWork({ readThrough: 5 }));
    expect(run(before, read(4))).toBe(before);
  });

  test("correcting works in both directions", () => {
    const library = run(withWorks(makeWork({ readThrough: 12, extra: [20] })), {
      type: "setReadThrough",
      id: "work",
      chapter: 7,
    });
    expect(work(library)).toMatchObject({ readThrough: 7, extra: [] });
  });
});

describe("sources", () => {
  const learn = (over: object): Command => ({
    type: "learnSource",
    id: "work",
    siteId: "site",
    key: "/w",
    total: null,
    complete: null,
    chapters: [],
    externalIds: {},
    altTitles: [],
    authors: [],
    cover: null,
    ...over,
  });

  test("the first site that names the authors fills them, for good", () => {
    const empty = run(withWorks(makeWork()), learn({ authors: [] }));
    expect(work(empty).authors).toBeNull();
    const filled = run(empty, learn({ authors: ["Mara Voss"] }));
    expect(work(filled).authors).toEqual(["Mara Voss"]);
    expect(work(run(filled, learn({ authors: ["Other"] }))).authors).toEqual(["Mara Voss"]);
    const emptied = run(filled, { type: "editWork", id: "work", patch: { authors: [] } });
    expect(work(run(emptied, learn({ authors: ["Mara Voss"] }))).authors).toEqual([]);
    // Another edit does not touch them.
    const renamed = run(filled, { type: "editWork", id: "work", patch: { title: "New" } });
    expect(work(renamed).authors).toEqual(["Mara Voss"]);
  });

  test("merging completes unknown authors, and keeps the most recent ones", () => {
    const merged = (mine: string[] | null, recent: string[] | null) =>
      work(
        run(withWorks(makeWork({ authors: mine, updatedAt: 1 })), {
          type: "importLibrary",
          mode: "merge",
          library: withWorks(makeWork({ authors: recent, updatedAt: 2 })),
        }),
      ).authors;
    expect(merged(["A"], null)).toEqual(["A"]);
    expect(merged(["A"], ["B"])).toEqual(["B"]);
    expect(merged(["A"], [])).toEqual([]);
  });

  test("learning keeps the user's total until the site has a new one", () => {
    const sources = [makeSource({ total: 140 })];
    const library = withWorks(makeWork({ total: 130, sources }));
    expect(work(run(library, learn({ total: 140 }))).total).toBe(130);
    expect(work(run(library, learn({ total: 141 }))).total).toBe(141);
  });

  test("a long work only keeps the addresses around the reading point", () => {
    const chapters = Array.from({ length: 1_200 }, (_, i) => ({
      n: i + 1,
      url: `https://a.test/w/${i + 1}`,
    }));
    const library = run(withWorks(makeWork({ readThrough: 600 })), learn({ chapters }));
    const kept = work(library).sources[0]?.chapters ?? [];
    expect([kept[0]?.n, kept.at(-1)?.n]).toEqual([550, 849]);
    expect(run(library, learn({ chapters }))).toBe(library);
  });

  test("learning nothing new returns the same library", () => {
    const library = withWorks(makeWork());
    expect(run(library, learn({}))).toBe(library);
  });

  test("another numbering is converted with the offset", () => {
    const source = makeSource({ siteId: "other", key: "/o", offset: 21, total: 48 });
    const { lastReadAt: _, ...given } = source;
    const library = run(withWorks(makeWork({ total: 12 })), {
      type: "linkSource",
      id: "work",
      source: given,
      altTitle: "Iron Mist",
    });
    expect(work(library).total).toBe(27);
    expect(work(library).altTitles).toEqual(["Iron Mist"]);
  });
});

describe("undo", () => {
  test("restores what the command changed, and only that", () => {
    const before = withWorks(makeWork(), makeWork({ id: "other", title: "Other" }));
    const after = run(before, { type: "removeWorks", ids: ["work"] });
    const undo = undoOf(before, after);
    const later = run(after, { type: "readChapters", id: "other", chapters: [1] });
    const restored = applyUndo(later, undo);
    expect(work(restored)).toEqual(work(before));
    expect(work(restored, "other").readThrough).toBe(1);
    expect(restored.removed).toEqual([]);
  });

  test("removes what the command created", () => {
    const before = withWorks();
    const after = run(before, {
      type: "addWorks",
      works: [{ id: "new", title: "New", state: "todo", tags: ["A"] }],
    });
    expect(librarySchema.safeParse(after).success).toBe(true);
    expect(applyUndo(after, undoOf(before, after))).toEqual(before);
  });
});

describe("rating and favorites", () => {
  const edit = (patch: object) => ({ type: "editWork", id: "work", patch }) as Command;

  test("are kept by the other edits, and cleared on demand", () => {
    const rated = run(withWorks(makeWork()), edit({ rating: 4.5, favorite: true }));
    const renamed = run(rated, commandSchema.parse(edit({ title: "New" })));
    expect(work(renamed)).toMatchObject({ title: "New", rating: 4.5, favorite: true });
    expect(work(run(renamed, edit({ rating: null }))).rating).toBeNull();
  });

  test("only half stars from 0.5 to 5 are accepted", () => {
    const accepts = (rating: number) => commandSchema.safeParse(edit({ rating })).success;
    expect([0, 0.5, 3, 4.5, 5, 5.5, 3.2].map(accepts)).toEqual([
      false,
      true,
      true,
      true,
      true,
      false,
      false,
    ]);
  });

  test("merging loses neither", () => {
    const mine = withWorks(makeWork({ rating: 3, favorite: true, updatedAt: 1 }));
    const file = (over: Partial<Work>) => withWorks(makeWork({ updatedAt: 2, ...over }));
    const merged = (over: Partial<Work>) =>
      work(run(mine, { type: "importLibrary", mode: "merge", library: file(over) }));
    expect(merged({})).toMatchObject({ rating: 3, favorite: true });
    expect(merged({ rating: 5 }).rating).toBe(5);
  });
});

describe("import of a file", () => {
  const merge = (library: Library, file: Library) =>
    run(library, { type: "importLibrary", library: file, mode: "merge" });

  test("keeps the furthest progress and the latest edits", () => {
    const mine = withWorks(makeWork({ readThrough: 20, title: "Old", updatedAt: 5, tags: ["a"] }));
    const file = withWorks(makeWork({ readThrough: 12, title: "New", updatedAt: 9, tags: ["b"] }));
    expect(work(merge(mine, file))).toMatchObject({
      title: "New",
      altTitles: ["Old"],
      readThrough: 20,
      tags: ["b", "a"],
    });
  });

  test("recognises the same site and work added separately on two browsers", () => {
    const mine = withWorks(makeWork({ readThrough: 3 }));
    const file: Library = {
      ...EMPTY_LIBRARY,
      sites: [makeSite({ id: "s2" })],
      works: {
        w2: makeWork({ id: "w2", readThrough: 8, sources: [makeSource({ siteId: "s2" })] }),
      },
    };
    const merged = merge(mine, file);
    expect(Object.keys(merged.works)).toEqual(["work"]);
    expect(work(merged).readThrough).toBe(8);
    expect(merged.sites).toHaveLength(1);
    expect(work(merged).sources).toHaveLength(1);
  });

  test("does not bring back a removed work, unless it changed since", () => {
    const file = withWorks(makeWork({ updatedAt: 50 }));
    const mine = run(file, { type: "removeWorks", ids: ["work"] });
    expect(merge(mine, file).works).toEqual({});
    const later = withWorks(makeWork({ updatedAt: 150 }));
    expect(work(merge(mine, later)).id).toBe("work");
  });

  test("translates the numbers of a work counted differently", () => {
    const b = { siteId: "b", key: "/b", url: "https://b.test/b" };
    const mine = withWorks(
      makeWork({ readThrough: 10, sources: [makeSource(), makeSource({ ...b, offset: 100 })] }),
    );
    const file = withWorks(
      makeWork({ id: "other", readThrough: 112, sources: [makeSource({ ...b, offset: 0 })] }),
    );
    const merged = work(merge(mine, file));
    expect(merged.readThrough).toBe(12);
    expect(merged.sources.map(({ siteId, offset }) => [siteId, offset]).toSorted()).toEqual([
      ["b", 100],
      ["site", 0],
    ]);
  });

  test("never removes a work of this browser", () => {
    const mine = withWorks(makeWork({ updatedAt: 50 }));
    const file = { ...EMPTY_LIBRARY, removed: [{ id: "work", at: 9_999_999_999_999 }] };
    const merged = merge(mine, file);
    expect(Object.keys(merged.works)).toEqual(["work"]);
    expect(merged.removed).toEqual([]);
  });

  test("importing twice changes nothing more", () => {
    const file = withWorks(makeWork({ readThrough: 8, tags: ["a"] }));
    const once = merge(withWorks(makeWork({ readThrough: 3 })), file);
    expect(merge(once, file)).toEqual(once);
  });

  test("replace takes the file as it is", () => {
    const file = withWorks(makeWork({ id: "x" }));
    const command: Command = { type: "importLibrary", library: file, mode: "replace" };
    expect(run(withWorks(makeWork()), command)).toBe(file);
  });
});

describe("types", () => {
  const names = (library: Library) => library.types.map((type) => type.name);
  const typed = (typeId: string | null = "manga"): Library => ({
    ...withWorks(makeWork({ typeId })),
    sites: [makeSite({ typeId })],
  });

  test("are added and renamed, never twice under the same name", () => {
    const library = run(typed(), { type: "addType", id: "bd", name: "BD" });
    expect(names(library)).toEqual(["Manga", "Webtoon", "Novel", "BD"]);
    expect(run(library, { type: "addType", id: "x", name: "bd" })).toBe(library);
    expect(run(library, { type: "renameType", id: "bd", name: "MANGA" })).toBe(library);
    expect(names(run(library, { type: "renameType", id: "bd", name: "Bd" }))[3]).toBe("Bd");
  });

  test("setType ignores a type that does not exist, and changes only what differs", () => {
    const library = typed(null);
    expect(run(library, { type: "setType", ids: ["work"], typeId: "gone" })).toBe(library);
    expect(run(library, { type: "setType", ids: ["work"], typeId: null })).toBe(library);
    const set = run(library, { type: "setType", ids: ["work", "none"], typeId: "novel" });
    expect(work(set)).toMatchObject({ typeId: "novel", updatedAt: 100 });
  });

  test("removing one gives another to its works and sites, and can be undone", () => {
    const before = typed();
    const after = run(before, { type: "removeType", id: "manga", to: "novel" });
    expect(names(after)).toEqual(["Webtoon", "Novel"]);
    expect([work(after).typeId, after.sites[0]?.typeId]).toEqual(["novel", "novel"]);
    const none = run(before, { type: "removeType", id: "manga", to: "manga" });
    expect([work(none).typeId, none.sites[0]?.typeId]).toEqual([null, null]);
    expect(applyUndo(after, undoSchema.parse(undoOf(before, after)))).toEqual(before);
  });

  test("undoing something else does not bring the first types back", () => {
    const before: Library = { ...withWorks(makeWork()), types: [] };
    const after = run(before, { type: "setState", ids: ["work"], state: "done" });
    expect(applyUndo(after, undoSchema.parse(undoOf(before, after))).types).toEqual([]);
  });

  test("editing a site keeps its type", () => {
    const command = commandSchema.parse({ type: "editSite", id: "site", patch: { name: "A" } });
    expect(run(typed(), command).sites[0]).toMatchObject({ name: "A", typeId: "manga" });
  });

  test("a library stored before the types gets the first ones, its works have none", () => {
    const { types: _t, ...old } = withWorks(makeWork());
    const { typeId: _w, ...oldWork } = work(withWorks(makeWork()));
    const { typeId: _s, ...oldSite } = makeSite();
    const read = librarySchema.parse({ ...old, works: { work: oldWork }, sites: [oldSite] });
    expect(read.types).toEqual([...DEFAULT_TYPES]);
    expect([work(read).typeId, read.sites[0]?.typeId]).toEqual([null, null]);
  });

  test("importing matches them by name, and does not bring back the unused first ones", () => {
    const merge = (library: Library, file: Library) =>
      run(library, { type: "importLibrary", library: file, mode: "merge" });
    const mine: Library = { ...withWorks(makeWork()), types: [{ id: "x", name: "bd" }] };
    const file: Library = {
      ...withWorks(makeWork({ typeId: "y" }), makeWork({ id: "n", typeId: "novel", sources: [] })),
      types: [...DEFAULT_TYPES, { id: "y", name: "BD" }],
    };
    const merged = merge(mine, file);
    expect(merged.types).toEqual([
      { id: "x", name: "bd" },
      { id: "novel", name: "Novel" },
    ]);
    expect([work(merged).typeId, work(merged, "n").typeId]).toEqual(["x", "novel"]);
    expect(merge(merged, file)).toEqual(merged);
  });
});

describe("saga of a work", () => {
  const set = (title: string, volume: number | null = null): Command => ({
    type: "setSaga",
    id: "work",
    newId: "new",
    title,
    volume,
  });

  test("is created once, then found by its name", () => {
    const before = withWorks(makeWork());
    const after = run(before, set("Les Marées", 2));
    expect(after.sagas).toEqual([{ id: "new", title: "Les Marées" }]);
    expect(work(after).saga).toEqual({ id: "new", volume: 2 });
    expect(applyUndo(after, undoOf(before, after))).toEqual(before);
    const again = run(after, { ...set("les marees", 3), newId: "other" } as Command);
    expect(again.sagas).toEqual(after.sagas);
    expect(work(again).saga).toEqual({ id: "new", volume: 3 });
    expect(run(after, set("Les Marées", 2))).toBe(after);
  });

  test("an empty name takes the work out; an unknown work changes nothing", () => {
    const library = run(withWorks(makeWork()), set("Tides"));
    expect(work(run(library, set(""))).saga).toBeNull();
    expect(run(EMPTY_LIBRARY, set("Tides"))).toBe(EMPTY_LIBRARY);
  });
});
