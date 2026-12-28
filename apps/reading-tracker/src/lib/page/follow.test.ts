import { expect, test } from "bun:test";
import {
  currentPage,
  hasMoved,
  isEndVisible,
  NO_END,
  nextEnd,
  readPaged,
  readRatio,
  readStrip,
  scrollForRatio,
} from "./follow";

const view = { top: 0, bottom: 1_000 };
/** `count` pages of 1500 px, scrolled by `y`. */
const strip = (count: number, y: number) =>
  Array.from({ length: count }, (_, i) => ({ top: i * 1_500 - y, bottom: (i + 1) * 1_500 - y }));
const state = (count: number, y: number, over = {}) => ({
  pages: strip(count, y),
  zone: { top: -y, bottom: count * 1_500 - y },
  view,
  lastLoaded: true,
  announced: null,
  ...over,
});

test("currentPage is the one in the middle of the window", () => {
  expect(currentPage(strip(4, 0), view)).toBe(1);
  expect(currentPage(strip(4, 900), view)).toBe(1);
  expect(currentPage(strip(4, 1_100), view)).toBe(2);
  expect(currentPage(strip(4, 9_000), view)).toBe(4);
  expect(currentPage(strip(4, -3_000), view)).toBe(1);
});

test("the ratio can be restored", () => {
  const zone = { top: -2_000, bottom: 8_000 };
  const ratio = readRatio(zone, view);
  expect(ratio).toBeCloseTo(0.3);
  expect(scrollForRatio(zone, view, ratio)).toBeCloseTo(0);
  expect(scrollForRatio(zone, view, 0.5)).toBeCloseTo(2_000);
  expect(readRatio({ top: 0, bottom: 0 }, view)).toBe(0);
});

test("the end is the one of the chapter, not of the document", () => {
  expect(readStrip(state(4, 4_900)).atEnd).toBe(false);
  expect(readStrip(state(4, 4_970)).atEnd).toBe(true);
  expect(readStrip(state(4, 7_500)).atEnd).toBe(true);
  expect(isEndVisible({ top: 0, bottom: 0 }, view)).toBe(false);
});

test("no end while the last page is not loaded", () => {
  expect(readStrip(state(4, 5_000, { lastLoaded: false })).atEnd).toBe(false);
});

test("a reader that only creates some pages announces the real number", () => {
  const reading = readStrip(state(3, 5_000, { announced: { page: 7, pages: 20 } }));
  expect(reading).toEqual({ page: 7, pages: 20, ratio: 0.35, atEnd: false });
  expect(readStrip(state(3, 5_000, { announced: { page: 20, pages: 20 } })).atEnd).toBe(true);
});

test("a text has no pages", () => {
  const reading = readStrip({ ...state(0, 0), zone: { top: -1_000, bottom: 3_000 } });
  expect(reading).toEqual({ page: 0, pages: 0, ratio: 0.5, atEnd: false });
});

test("page by page", () => {
  expect(readPaged(3, 20).atEnd).toBe(false);
  expect(readPaged(20, 20).atEnd).toBe(true);
  expect(readPaged(0, 0).atEnd).toBe(false);
});

test("nextEnd waits a little, longer when nothing was scrolled", () => {
  const at = { atEnd: true, elapsed: 500 };
  let end = nextEnd(NO_END, { ...at, moved: true });
  expect(end.done).toBe(false);
  end = nextEnd(end, { ...at, moved: true });
  expect(end.done).toBe(true);
  expect(nextEnd(end, { atEnd: false, moved: true, elapsed: 0 }).done).toBe(true);

  let short = NO_END;
  for (let i = 0; i < 7; i += 1) {
    short = nextEnd(short, { ...at, moved: false });
  }
  expect(short.done).toBe(false);
  expect(nextEnd(short, { ...at, moved: false }).done).toBe(true);
  expect(nextEnd(short, { atEnd: false, moved: false, elapsed: 500 })).toEqual(NO_END);
});

test("hasMoved ignores tiny moves", () => {
  const reading = readStrip(state(4, 0));
  expect(hasMoved(null, reading)).toBe(true);
  expect(hasMoved(reading, { ...reading, ratio: reading.ratio + 0.001 })).toBe(false);
  expect(hasMoved(reading, { ...reading, page: 2 })).toBe(true);
});
