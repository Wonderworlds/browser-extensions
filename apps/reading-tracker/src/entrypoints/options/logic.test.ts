import { describe, expect, test } from "bun:test";
import { EMPTY_LIBRARY, type Library, type Work } from "@/lib/model";
import { makeSite, makeSource, makeWork } from "@/lib/test-utils";
import { proposeUrl } from "./feedback";
import {
  combineTags,
  countChoices,
  countTagChoices,
  countTags,
  cycleTag,
  type Filters,
  filterWorks,
  hasFilters,
  keepOrder,
  lastPage,
  NO_FILTERS,
  NO_TAG,
  PAGE_SIZE,
  pageItems,
  parseAuthors,
  relativeDay,
  renameFilterTag,
  sitesOf,
  sortWorks,
  tagChoice,
  tagState,
  validFilters,
} from "./library-view";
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
    expect(found({ tags: [NO_TAG] })).toEqual(["etale"]);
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
  expect(found({ tags: ["steampunk", NO_TAG], anyTag: true })).toEqual(["brume", "etale"]);
  expect(found({ tags: [], anyTag: true })).toHaveLength(3);
});

test("filters by rating, both ends included", () => {
  const rate = (rating: number | null, id: string) => makeWork({ id, rating });
  const rated = { a: rate(4, "a"), b: rate(4.5, "b"), c: rate(2.5, "c"), d: rate(null, "d") };
  const shown = (rating: Filters["rating"]) =>
    idsOf(filterWorks({ ...library, works: rated }, { ...NO_FILTERS, rating }));
  expect(shown("high")).toEqual(["a", "b"]);
  expect(shown("top")).toEqual(["b"]);
  expect(shown("low")).toEqual(["c"]);
  expect(shown("none")).toEqual(["d"]);
  expect(shown(null)).toHaveLength(4);
});

test("hasFilters ignores how the tags are combined", () => {
  expect(hasFilters({ ...NO_FILTERS, query: " ", anyTag: true })).toBe(false);
  expect(hasFilters({ ...NO_FILTERS, rating: "none" })).toBe(true);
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
      [NO_TAG]: 1,
    });
    expect(tags({ excluded: ["steampunk"] })).toEqual({ steampunk: 1, lesoir: 1, [NO_TAG]: 1 });
  });
});

test("excludes the works that have one of the tags", () => {
  expect(found({ excluded: ["steampunk"] })).toEqual(["etale", "kitsune"]);
  expect(found({ excluded: ["steampunk"], tags: ["lesoir"] })).toEqual(["kitsune"]);
  expect(found({ excluded: ["steampunk"], tags: ["lesoir"], anyTag: true })).toEqual(["kitsune"]);
  expect(found({ excluded: [NO_TAG] })).toEqual(["brume", "kitsune"]);
  expect(hasFilters({ ...NO_FILTERS, excluded: ["steampunk"] })).toBe(true);
});

test("cycleTag includes, excludes, then forgets", () => {
  const once = cycleTag(NO_FILTERS, "a");
  expect([once.tags, once.excluded, tagChoice(once, "a")]).toEqual([["a"], [], "included"]);
  const twice = cycleTag(once, "a");
  expect([twice.tags, twice.excluded, tagChoice(twice, "a")]).toEqual([[], ["a"], "excluded"]);
  expect(cycleTag(twice, "a")).toEqual(NO_FILTERS);
});

test("cycleTag: no tag and the tags exclude each other, unless one is enough", () => {
  const next = (tags: string[], value: string, anyTag = false) =>
    cycleTag({ ...NO_FILTERS, tags, anyTag }, value).tags;
  expect(next(["a"], "b")).toEqual(["a", "b"]);
  expect(next(["a", "b"], NO_TAG)).toEqual([NO_TAG]);
  expect(next([NO_TAG], "a")).toEqual(["a"]);
  expect(next([NO_TAG], "a", true)).toEqual([NO_TAG, "a"]);
});

test("renameFilterTag follows a merge, without both including and excluding", () => {
  const filters = { ...NO_FILTERS, tags: ["a"], excluded: ["b", "c"] };
  expect(renameFilterTag(filters, "b", "a")).toMatchObject({ tags: ["a"], excluded: ["c"] });
});

test("combineTags forgets no tag when it cannot be kept", () => {
  const any = { ...NO_FILTERS, tags: ["a", NO_TAG], anyTag: true };
  expect(combineTags(any, false)).toMatchObject({ tags: ["a"], anyTag: false });
  expect(combineTags({ ...any, tags: [NO_TAG] }, false).tags).toEqual([NO_TAG]);
});

test("validFilters forgets a removed tag or site", () => {
  const filters = {
    ...NO_FILTERS,
    tags: ["lesoir", "gone", NO_TAG],
    excluded: ["gone", "steampunk"],
    siteIds: ["gone", "other"],
  };
  expect(validFilters(filters, library)).toMatchObject({
    tags: ["lesoir", NO_TAG],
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
  test("countTags counts works and the ones without tag", () => {
    expect(countTags(library)).toEqual({
      tags: [
        { value: "lesoir", label: "Le soir", count: 2 },
        { value: "steampunk", label: "Steampunk", count: 1 },
      ],
      untagged: 1,
    });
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

test("pages of 25, with the ends and the neighbours", () => {
  expect([0, 1, PAGE_SIZE, PAGE_SIZE + 1].map(lastPage)).toEqual([0, 0, 0, 1]);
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
