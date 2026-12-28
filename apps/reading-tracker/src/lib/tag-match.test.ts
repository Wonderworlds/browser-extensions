import { expect, test } from "bun:test";
import { keptTags, matchTags } from "./tag-match";

const own = [
  { value: "sf", label: "SF" },
  { value: "tranchedevie", label: "Tranche de vie" },
  { value: "sport", label: "Sport" },
  { value: "arelire", label: "À relire" },
];

test("recognises the user's tags: spelling, plural, usual translation", () => {
  const found = matchTags(["Steampunk", "Sci-Fi", "Slice of Life", "SPORTS"], own);
  expect(found.map(({ label, known }) => [label, known])).toEqual([
    ["SF", true],
    ["Tranche de vie", true],
    ["Sport", true],
    ["Steampunk", false],
  ]);
  expect(found[0]?.names).toEqual(["Sci-Fi"]);
});

test("two names of the same new tag are offered once", () => {
  const found = matchTags(["Comedy", "Comédie", "comedy", "Sci-Fi", "Science Fiction"], []);
  expect(found.map(({ label, names }) => [label, names])).toEqual([
    ["Comedy", ["Comédie"]],
    ["Sci-Fi", ["Science Fiction"]],
  ]);
});

test("different tags stay apart", () => {
  expect(matchTags(["Shounen", "Shounen Ai", "Game", "Gore"], own)).toHaveLength(4);
});

test("a work only receives its own tags, among those kept", () => {
  const found = matchTags(["Sci-Fi", "Steampunk", "Drama"], own);
  const kept = keptTags(
    ["Science Fiction", "Sci-Fi", "Drama"],
    found,
    new Set(["sf", "steampunk"]),
  );
  expect(kept.map(({ value }) => value)).toEqual(["sf"]);
});
