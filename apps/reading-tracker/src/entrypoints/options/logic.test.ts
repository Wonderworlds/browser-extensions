import { describe, expect, test } from "bun:test";
import { EMPTY_LIBRARY, type Library, type Work } from "@/lib/model";
import { makeSite, makeSource, makeWork } from "@/lib/test-utils";
import { proposeUrl } from "./feedback";
import {
  ALL,
  countTags,
  type Filters,
  filterWorks,
  NO_FILTERS,
  NO_TAG,
  nextSort,
  relativeDay,
  sitesOf,
  sortWorks,
  tagState,
  toggleTag,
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
    expect(found({ group: "reading" })).toEqual(["brume"]);
    expect(found({ group: "upToDate" })).toEqual(["kitsune"]);
  });

  test("filters by site, and by all the chosen tags", () => {
    expect(found({ siteId: "other" })).toEqual(["kitsune"]);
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

test("toggleTag: no tag and the tags exclude each other", () => {
  expect(toggleTag(["a"], "b")).toEqual(["a", "b"]);
  expect(toggleTag(["a", "b"], "a")).toEqual(["b"]);
  expect(toggleTag(["a", "b"], NO_TAG)).toEqual([NO_TAG]);
  expect(toggleTag([NO_TAG], "a")).toEqual(["a"]);
});

test("validFilters forgets a removed tag or site", () => {
  const filters = { ...NO_FILTERS, tags: ["lesoir", "gone", NO_TAG], siteId: "gone" };
  expect(validFilters(filters, library)).toMatchObject({ tags: ["lesoir", NO_TAG], siteId: ALL });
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

  test("nextSort reverses the same column", () => {
    const first = nextSort({ by: "title", direction: "ascending" }, "progress");
    expect(first).toEqual({ by: "progress", direction: "descending" });
    expect(nextSort(first, "progress").direction).toBe("ascending");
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
