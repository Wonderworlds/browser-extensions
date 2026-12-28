import { describe, expect, test } from "bun:test";
import { applyUndo, undoOf } from "./commands";
import { EMPTY_LIBRARY, type Library, type Work } from "./model";
import { moveWorks, sitesOfMove } from "./move";
import { makeSite, makeSource, makeWork } from "./test-utils";

const libraryOf = (works: Work[], over: Partial<Library> = {}): Library => ({
  ...EMPTY_LIBRARY,
  works: Object.fromEntries(works.map((work) => [work.id, work])),
  ...over,
});
const b = makeSite({ id: "b", name: "b.test", origins: ["https://b.test"] });
const night = makeWork({
  id: "night",
  title: "Night",
  tags: ["evening"],
  rating: 4.5,
  favorite: true,
  note: "Slow",
  readThrough: 12,
  saga: { id: "saga", volume: 2 },
  sources: [makeSource({ siteId: "b", key: "/night" })],
});
const from = libraryOf([makeWork(), night], {
  sites: [makeSite(), b],
  tags: [
    { value: "evening", label: "Evening" },
    { value: "day", label: "Day" },
  ],
  sagas: [{ id: "saga", title: "Tides" }],
});

function move(source: Library, target: Library, ids: string[]) {
  const moved = moveWorks(source, target, ids, 10);
  if (!moved) {
    throw new Error("Nothing moved");
  }
  return moved;
}

describe("moveWorks", () => {
  test("takes the type of the works, under the name it has in the other list", () => {
    const source = { ...from, types: [{ id: "bd", name: "BD" }] };
    const works = { ...source.works, night: { ...night, typeId: "bd" } };
    const target = { ...EMPTY_LIBRARY, types: [{ id: "own", name: "Bd" }] };
    expect(move({ ...source, works }, target, ["night"]).to).toMatchObject({
      types: [{ id: "own", name: "Bd" }],
      works: { night: { typeId: "own" } },
    });
    expect(move({ ...source, works }, { ...target, types: [] }, ["night"]).to.types).toEqual([
      { id: "bd", name: "BD" },
    ]);
  });

  test("takes the works with their site, tags and saga, and nothing else", () => {
    const moved = move(from, EMPTY_LIBRARY, ["night"]);
    expect(moved.to).toEqual(
      libraryOf([night], {
        sites: [b],
        tags: [{ value: "evening", label: "Evening" }],
        sagas: [{ id: "saga", title: "Tides" }],
      }),
    );
    expect(Object.keys(moved.from.works)).toEqual(["work"]);
    expect(moved.from.sites.map((site) => site.id)).toEqual(["site"]);
  });

  test("uses the site that the other list already follows at this address", () => {
    const own = makeSite({ id: "own", origins: ["https://b.test"], measure: "chapter" });
    const { to } = move(from, libraryOf([], { sites: [own] }), ["night"]);
    expect(to.sites).toEqual([own]);
    expect(to.works["night"]?.sources[0]?.siteId).toBe("own");
  });

  test("merges with the same work of the other list", () => {
    const own = makeWork({ id: "own", readThrough: 3, sources: night.sources, rating: null });
    const { to } = move(from, libraryOf([own], { sites: [b] }), ["night"]);
    expect(Object.keys(to.works)).toEqual(["own"]);
    expect(to.works["own"]).toMatchObject({ readThrough: 12, rating: 4.5, favorite: true });
  });

  test("a work can come back, and both lists can be undone", () => {
    const away = move(from, EMPTY_LIBRARY, ["night"]);
    const back = move(away.to, away.from, ["night"]);
    expect(back.to.works["night"]).toEqual(night);
    expect(back.from.works).toEqual({});
    expect(applyUndo(away.from, undoOf(from, away.from))).toEqual(from);
    expect(applyUndo(away.to, undoOf(EMPTY_LIBRARY, away.to))).toEqual(EMPTY_LIBRARY);
  });

  test("nothing to move", () => {
    expect(moveWorks(from, EMPTY_LIBRARY, ["unknown"], 1)).toBeNull();
  });
});

test("sitesOfMove tells the sites that leave from those still used", () => {
  const second = makeWork({ id: "second" });
  const library = libraryOf([makeWork(), second, night], { sites: [makeSite(), b] });
  const { leaving, staying } = sitesOfMove(library, ["night", "second"]);
  expect(leaving.map((site) => site.id)).toEqual(["b"]);
  expect(staying.map((site) => site.id)).toEqual(["site"]);
});
