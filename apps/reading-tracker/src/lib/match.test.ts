import { expect, test } from "bun:test";
import { findMatches, suggestWorks } from "./match";
import { EMPTY_LIBRARY } from "./model";
import { makeWork } from "./test-utils";

const library = {
  ...EMPTY_LIBRARY,
  works: {
    a: makeWork({ id: "a", title: "Brume de fer", altTitles: ["Iron Mist"] }),
    b: makeWork({ id: "b", title: "Brume de fer : origines", externalIds: { anilist: "7" } }),
    c: makeWork({ id: "c", title: "鬼滅の刃" }),
  },
};
const page = (title: string | null, over = {}) => ({
  title,
  altTitles: [],
  externalIds: {},
  ...over,
});
const found = (...args: Parameters<typeof page>) =>
  findMatches(library, page(...args)).map(({ work, reason }) => `${work.id}:${reason}`);

test("a shared identifier wins over titles, then the title over the alternative ones", () => {
  expect(found("BRUME de fer", { externalIds: { anilist: "7" } })).toEqual([
    "b:externalId",
    "a:title",
  ]);
  expect(found("Iron mist!")).toEqual(["a:altTitle"]);
  expect(found("鬼滅の刃")).toEqual(["c:title"]);
});

test("nothing matches an unknown or missing title", () => {
  expect(found("Other")).toEqual([]);
  expect(found(null)).toEqual([]);
});

test("suggestions are close titles", () => {
  expect(suggestWorks(library, ["Brume de fer origines"]).map((work) => work.id)).toContain("b");
  expect(suggestWorks(library, ["Kitsune"])).toEqual([]);
});
