import { expect, test } from "bun:test";
import { makeSource, makeWork } from "@/lib/test-utils";
import { chapterNumbers, openableChapters, rangeAround } from "./chapters";

const url = "https://a.test/c";

test("lists every chapter, with the special ones, in the work's numbers", () => {
  const work = makeWork({
    total: 3,
    sources: [
      makeSource({
        offset: 10,
        chapters: [
          { n: 11, url },
          { n: 12.5, url },
          { n: 14, url },
        ],
      }),
    ],
  });
  expect(chapterNumbers(work)).toEqual([1, 2, 2.5, 3, 4]);
  expect([...openableChapters(work)]).toEqual([1, 2.5, 4]);
});

test("displays a few chapters around the next one", () => {
  const work = makeWork({ total: 1_000, readThrough: 500 });
  const numbers = chapterNumbers(work);
  const { start, end } = rangeAround(numbers, work);
  expect(numbers.slice(start, end)).toEqual([499, 500, 501, 502, 503, 504]);
});

test("stays inside a short or finished list", () => {
  const done = makeWork({ total: 8, readThrough: 8 });
  expect(rangeAround(chapterNumbers(done), done)).toEqual({ start: 2, end: 8 });
  expect(rangeAround([], makeWork())).toEqual({ start: 0, end: 0 });
});
