import { describe, expect, test } from "bun:test";
import { EMPTY_LIBRARY, type Library, type Work } from "@/lib/model";
import { makeSite, makeSource, makeWork } from "@/lib/test-utils";
import { proposeUrl } from "./feedback";
import {
  countChoices,
  countRatings,
  countTagChoices,
  countTags,
  cycleTag,
  type Filters,
  filterWorks,
  hasFilters,
  keepOrder,
  libraryOfTab,
  NO_FILTERS,
  pageItems,
  parseAuthors,
  pickRating,
  ratingFilter,
  ratingRange,
  relativeDay,
  renameFilterTag,
  sitesOf,
  sortWorks,
  tabsOf,
  tagChoice,
  tagState,
  validFilters,
} from "./library-view";
import { ALL_TYPES, hrefOf, openTab, parseRoute, UNTYPED } from "./route";
import { parseAddress } from "./sites";

const brume = makeWork({
  id: "brume",
  title: "Brume de fer",
  altTitles: ["Iron Mist"],
  authors: ["Élise Marchand"],
  tags: ["steampunk", "lesoir"],
  readThrough: 7,
  total: 12,
  lastReadAt: 20,
});
const kitsune = makeWork({
  id: "kitsune",
  title: "Kitsune 404",
  tags: ["lesoir"],
  readThrough: 108,
  total: 108,
  sources: [makeSource({ siteId: "other", url: "https://b.test/k" })],
  lastReadAt: 10,
});
const etale = makeWork({
  id: "etale",
  title: "Étale",
  state: "todo",
  saga: { id: "tides", volume: 3 },
});
const library: Library = {
  ...EMPTY_LIBRARY,
  works: { brume, kitsune, etale },
  tags: [
    { value: "steampunk", label: "Steampunk" },
    { value: "lesoir", label: "Le soir" },
  ],
  sagas: [{ id: "tides", title: "Cycle des Marées" }],
  sites: [makeSite(), makeSite({ id: "other", name: "b.test", origins: ["https://b.test"] })],
};
const idsOf = (works: readonly Work[]) => works.map((work) => work.id);
const found = (over: Partial<Filters>) =>
  idsOf(filterWorks(library, { ...NO_FILTERS, ...over })).toSorted();

describe("filterWorks", () => {
  test("searches titles, other titles, authors and sagas without accents", () => {
    expect(found({ query: "iron mist" })).toEqual(["brume"]);
    expect(found({ query: "MAREES" })).toEqual(["etale"]);
    expect(found({ query: "elise march" })).toEqual(["brume"]);
    expect(found({ query: "  " })).toHaveLength(3);
  });

  test("filters by state, where up to date is not reading", () => {
    expect(found({ groups: ["reading"] })).toEqual(["brume"]);
    expect(found({ groups: ["upToDate"] })).toEqual(["kitsune"]);
  });

  test("filters by site, and by all the chosen tags", () => {
    expect(found({ siteIds: ["other"] })).toEqual(["kitsune"]);
    expect(found({ tags: ["lesoir"] })).toEqual(["brume", "kitsune"]);
    expect(found({ tags: ["lesoir", "steampunk"] })).toEqual(["brume"]);
  });
});

test("favorites are filtered with the search", () => {
  const works = { ...library.works, brume: { ...brume, favorite: true } };
  const shown = (query: string) =>
    idsOf(filterWorks({ ...library, works }, { ...NO_FILTERS, favorites: true, query }));
  expect(shown("")).toEqual(["brume"]);
  expect(shown("kitsune")).toEqual([]);
});

test("filters by several states or sites, one of them is enough", () => {
  expect(found({ groups: ["upToDate", "todo"] })).toEqual(["etale", "kitsune"]);
  expect(found({ siteIds: ["other", "site"] })).toHaveLength(3);
});

test("one of the tags is enough when asked", () => {
  expect(found({ tags: ["steampunk", "lesoir"], anyTag: true })).toEqual(["brume", "kitsune"]);
  expect(found({ tags: [], anyTag: true })).toHaveLength(3);
});

test("filters by rating, both ends included", () => {
  const rate = (rating: number | null, id: string) => makeWork({ id, rating });
  const rated = { a: rate(4, "a"), b: rate(4.5, "b"), c: rate(2.5, "c"), d: rate(null, "d") };
  const shown = (filter: Pick<Filters, "rating" | "unrated">) =>
    idsOf(filterWorks({ ...library, works: rated }, { ...NO_FILTERS, ...filter }));
  expect(shown(ratingFilter("high"))).toEqual(["a", "b"]);
  expect(shown(ratingFilter("top"))).toEqual(["b"]);
  expect(shown(ratingFilter("low"))).toEqual(["c"]);
  expect(shown(ratingFilter("none"))).toEqual(["d"]);
  expect(shown(ratingFilter(null))).toHaveLength(4);
  expect(shown({ rating: { min: 2.5, max: 4 }, unrated: true })).toEqual(["a", "c", "d"]);
  expect(countRatings({ ...library, works: rated }, NO_FILTERS)).toEqual([
    0, 0, 0, 0, 1, 0, 0, 1, 1, 0,
  ]);
});

test("a range of the table is recognized, another span is not", () => {
  const range = (filter: Partial<Filters>) => ratingRange({ ...NO_FILTERS, ...filter });
  expect(range(ratingFilter("high"))).toBe("high");
  expect(range(ratingFilter("none"))).toBe("none");
  expect(range({ rating: { min: 1, max: 2 } })).toBeNull();
  expect(range({})).toBeNull();
});

test("bars of the ratings: one, then a span, then a new start", () => {
  const four = pickRating(null, 4);
  expect(four).toEqual({ min: 4, max: 4 });
  expect(pickRating(four, 2.5)).toEqual({ min: 2.5, max: 4 });
  expect(pickRating(four, 4)).toBeNull();
  expect(pickRating({ min: 2.5, max: 4 }, 1)).toEqual({ min: 1, max: 1 });
});

test("hasFilters ignores how the tags are combined", () => {
  expect(hasFilters({ ...NO_FILTERS, query: " ", anyTag: true })).toBe(false);
  expect(hasFilters({ ...NO_FILTERS, unrated: true })).toBe(true);
});

describe("countChoices", () => {
  const count = (facet: Parameters<typeof countChoices>[2], over: Partial<Filters> = {}) =>
    Object.fromEntries(countChoices(library, { ...NO_FILTERS, ...over }, facet));

  test("ignores the filter itself, not the others", () => {
    expect(count("groups", { groups: ["todo"] })).toEqual({ reading: 1, upToDate: 1, todo: 1 });
    expect(count("groups", { siteIds: ["other"] })).toEqual({ upToDate: 1 });
    expect(count("rating")).toEqual({ none: 3 });
  });

  test("a tag counts what is left once included, or what it hides", () => {
    const tags = (over: Partial<Filters>) =>
      Object.fromEntries(countTagChoices(library, { ...NO_FILTERS, ...over }));
    expect(tags({ tags: ["steampunk"] })).toEqual({ steampunk: 1, lesoir: 1 });
    expect(tags({ tags: ["steampunk"], anyTag: true })).toEqual({
      steampunk: 1,
      lesoir: 2,
    });
    expect(tags({ excluded: ["steampunk"] })).toEqual({ steampunk: 1, lesoir: 1 });
  });
});

test("excludes the works that have one of the tags", () => {
  expect(found({ excluded: ["steampunk"] })).toEqual(["etale", "kitsune"]);
  expect(found({ excluded: ["steampunk"], tags: ["lesoir"] })).toEqual(["kitsune"]);
  expect(found({ excluded: ["steampunk"], tags: ["lesoir"], anyTag: true })).toEqual(["kitsune"]);
  expect(hasFilters({ ...NO_FILTERS, excluded: ["steampunk"] })).toBe(true);
});

test("cycleTag includes, excludes, then forgets", () => {
  const once = cycleTag(NO_FILTERS, "a");
  expect([once.tags, once.excluded, tagChoice(once, "a")]).toEqual([["a"], [], "included"]);
  const twice = cycleTag(once, "a");
  expect([twice.tags, twice.excluded, tagChoice(twice, "a")]).toEqual([[], ["a"], "excluded"]);
  expect(cycleTag(twice, "a")).toEqual(NO_FILTERS);
});

test("renameFilterTag follows a merge, without both including and excluding", () => {
  const filters = { ...NO_FILTERS, tags: ["a"], excluded: ["b", "c"] };
  expect(renameFilterTag(filters, "b", "a")).toMatchObject({ tags: ["a"], excluded: ["c"] });
});

test("validFilters forgets a removed tag or site", () => {
  const filters = {
    ...NO_FILTERS,
    tags: ["lesoir", "gone"],
    excluded: ["gone", "steampunk"],
    siteIds: ["gone", "other"],
  };
  expect(validFilters(filters, library)).toMatchObject({
    tags: ["lesoir"],
    excluded: ["steampunk"],
    siteIds: ["other"],
  });
});

describe("sortWorks", () => {
  const works = [brume, kitsune, etale];

  test("ignores accents in titles", () => {
    expect(idsOf(sortWorks(works, { by: "title", direction: "ascending" }))).toEqual([
      "brume",
      "etale",
      "kitsune",
    ]);
  });

  test("keeps unknown values last in both directions", () => {
    const sorted = (direction: "ascending" | "descending") =>
      idsOf(sortWorks(works, { by: "lastRead", direction }));
    expect(sorted("descending")).toEqual(["brume", "kitsune", "etale"]);
    expect(sorted("ascending")).toEqual(["kitsune", "brume", "etale"]);
    expect(idsOf(sortWorks(works, { by: "progress", direction: "descending" }))).toEqual([
      "kitsune",
      "brume",
      "etale",
    ]);
  });

  test("works without a rating are last, not lowest", () => {
    const rated = [{ ...brume, rating: 0.5 }, kitsune, { ...etale, rating: 4.5 }];
    const sorted = (direction: "ascending" | "descending") =>
      idsOf(sortWorks(rated, { by: "rating", direction }));
    expect(sorted("descending")).toEqual(["etale", "brume", "kitsune"]);
    expect(sorted("ascending")).toEqual(["brume", "etale", "kitsune"]);
  });

  test("states go from not started to finished", () => {
    expect(idsOf(sortWorks(works, { by: "state", direction: "ascending" }))).toEqual([
      "etale",
      "brume",
      "kitsune",
    ]);
  });
});

describe("tags", () => {
  test("countTags counts the works of each tag", () => {
    expect(countTags(library)).toEqual([
      { value: "lesoir", label: "Le soir", count: 2 },
      { value: "steampunk", label: "Steampunk", count: 1 },
    ]);
  });

  test("tagState tells all, some or none", () => {
    expect(tagState([brume, kitsune], "lesoir").checked).toBe(true);
    expect(tagState([brume, kitsune], "steampunk")).toEqual({ checked: "indeterminate", count: 1 });
    expect(tagState([etale], "lesoir").checked).toBe(false);
  });
});

test("sitesOf names a site that is no longer followed by its host", () => {
  const names = new Map([["site", "a.test"]]);
  const work = makeWork({
    sources: [makeSource(), makeSource({ key: "/2" }), ...kitsune.sources],
  });
  expect(sitesOf(work, names)).toEqual(["a.test", "b.test"]);
});

test("relativeDay follows the calendar, not 24 hours", () => {
  const now = new Date(2026, 4, 10, 8).getTime();
  const day = (month: number, date: number) =>
    relativeDay(new Date(2026, month, date, 23).getTime(), now, "fr");
  expect(day(4, 9)).toBe("Hier");
  expect(day(4, 5)).toBe("Il y a 5 jours");
  expect(day(2, 10)).toBe("Il y a 2 mois");
  expect(relativeDay(now + 5, now, "fr")).toBe("Aujourd’hui");
});

describe("parseAddress", () => {
  const origin = (text: string) => {
    const parsed = parseAddress(text, library.sites);
    return parsed.ok ? parsed.origin : parsed.error;
  };

  test("keeps the origin, with or without the scheme", () => {
    expect(origin(" comix.li/title/x?y=1 ")).toBe("https://comix.li");
    expect(origin("http://127.0.0.1:4321/a")).toBe("http://127.0.0.1:4321");
  });

  test("refuses what is not a site, and known addresses", () => {
    expect(
      ["", "hello", "ftp://a.test", "file:///etc/x.y", "chrome://settings.x"].map(origin),
    ).toEqual(Array(5).fill("invalid"));
    expect(origin("https://A.test/z")).toBe("known");
  });
});

test("proposeUrl only carries the version and the browser", () => {
  expect(proposeUrl("0.1.0", "Firefox")).toBe(
    "https://github.com/Wonderworlds/browser-extensions/issues/new?template=reading-tracker.yml&version=0.1.0&browser=Firefox",
  );
});

test("page numbers, with the ends and the neighbours", () => {
  expect(pageItems(0, 0)).toEqual([0]);
  expect(pageItems(2, 4)).toEqual([0, 1, 2, 3, 4]);
  expect(pageItems(5, 9)).toEqual([0, null, 4, 5, 6, null, 9]);
  expect(pageItems(3, 9)).toEqual([0, 1, 2, 3, 4, null, 9]);
});

test("keepOrder follows the given order, without the removed works", () => {
  expect(idsOf(keepOrder(library, ["kitsune", "gone", "brume"]))).toEqual(["kitsune", "brume"]);
});

test("parseAuthors separates the names, without duplicates", () => {
  expect(parseAuthors(" Mara  Voss, élise,Elise, ,")).toEqual(["Mara Voss", "élise"]);
  expect(parseAuthors(" ")).toEqual([]);
});

describe("tabs", () => {
  const typed: Library = {
    ...library,
    works: {
      brume: { ...brume, typeId: "manga" },
      kitsune: { ...kitsune, typeId: "gone" },
      etale,
    },
  };

  test("one per type, then the works without a type or whose type was removed", () => {
    const counts = (of: Library) =>
      tabsOf(of, Object.values(of.works)).map(({ name, count }) => `${name} ${count}`);
    expect(counts(typed)).toEqual(["Tout 3", "Manga 1", "Webtoon 0", "Novel 0", "Sans type 2"]);
    expect(counts({ ...typed, works: { brume: typed.works["brume"] ?? brume } })).toEqual([
      "Tout 1",
      "Manga 1",
      "Webtoon 0",
      "Novel 0",
    ]);
  });

  test("a tab only has its works", () => {
    const shown = (tab: string) => Object.keys(libraryOfTab(typed, tab).works);
    expect(shown(ALL_TYPES)).toHaveLength(3);
    expect(shown("manga")).toEqual(["brume"]);
    expect(shown("novel")).toEqual([]);
    expect(shown(UNTYPED)).toEqual(["kitsune", "etale"]);
  });

  test("the address keeps the tab, and falls back to all the works", () => {
    expect(parseRoute("")).toEqual({ section: "library", tab: ALL_TYPES });
    expect(parseRoute("#settings")).toEqual({ section: "settings", tab: ALL_TYPES });
    expect(parseRoute(hrefOf("tags", "a/b %"))).toEqual({ section: "tags", tab: "a/b %" });
    expect(parseRoute("#library/%")).toEqual({ section: "library", tab: "%" });
    expect(hrefOf("library")).toBe("#library");
    expect(openTab(typed, "novel")).toBe("novel");
    expect(openTab(typed, "gone")).toBe(ALL_TYPES);
    expect(openTab(typed, UNTYPED)).toBe(UNTYPED);
    expect(openTab({ ...typed, works: {} }, UNTYPED)).toBe(ALL_TYPES);
  });
});
