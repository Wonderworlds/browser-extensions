import { describe, expect, test } from "bun:test";
import {
  countRead,
  groupOf,
  isJump,
  isRead,
  markRead,
  markUnread,
  maxRead,
  nextChapter,
  resumeTarget,
  toSiteNumber,
  toWorkNumber,
} from "./progress";
import { makeSource, makeWork } from "./test-utils";

describe("read chapters", () => {
  test("reading in order moves readThrough", () => {
    expect(markRead({ readThrough: 10, extra: [] }, 11)).toEqual({ readThrough: 11, extra: [] });
    expect(markRead({ readThrough: 10, extra: [] }, 10.5)).toEqual({
      readThrough: 10.5,
      extra: [],
    });
    expect(markRead({ readThrough: 10.5, extra: [] }, 11).readThrough).toBe(11);
  });

  test("chapters cut into parts replace the whole one", () => {
    const parts = [11.1, 11.2, 12.1].reduce(markRead, { readThrough: 10, extra: [] as number[] });
    expect(parts).toEqual({ readThrough: 12.1, extra: [] });
    expect(isJump({ readThrough: 10, extra: [] }, 11.1)).toBe(false);
    expect(isJump({ readThrough: 10, extra: [] }, 11.5)).toBe(true);
    expect(isJump({ readThrough: 10, extra: [] }, 12.1)).toBe(true);
  });

  test("a chapter read ahead waits in extra until the gap is filled", () => {
    const ahead = markRead({ readThrough: 1, extra: [] }, 3);
    expect(ahead).toEqual({ readThrough: 1, extra: [3] });
    expect(maxRead(ahead)).toBe(3);
    expect(countRead(ahead)).toBe(2);
    expect(nextChapter({ ...ahead, reread: null })).toBe(2);
    expect(markRead(ahead, 2)).toEqual({ readThrough: 3, extra: [] });
  });

  test("reading again changes nothing", () => {
    expect(markRead({ readThrough: 5, extra: [8] }, 3)).toEqual({ readThrough: 5, extra: [8] });
    expect(markRead({ readThrough: 5, extra: [8] }, 8)).toEqual({ readThrough: 5, extra: [8] });
  });

  test("chapter 0 (prologue) is not read by default", () => {
    const start = { readThrough: 0, extra: [] };
    expect(isRead(start, 0)).toBe(false);
    expect(isRead(markRead(start, 0), 0)).toBe(true);
    expect(markRead(markRead(start, 0), 1)).toEqual({ readThrough: 1, extra: [0] });
  });

  test("unmarking keeps the chapters after", () => {
    const work = markUnread({ readThrough: 5, extra: [] }, 3);
    expect(work).toEqual({ readThrough: 2, extra: [4, 5] });
    expect(markRead(work, 3)).toEqual({ readThrough: 5, extra: [] });
  });

  test("a jump is reported, even when nothing is read yet", () => {
    expect(isJump({ readThrough: 12, extra: [] }, 20)).toBe(true);
    expect(isJump({ readThrough: 12, extra: [] }, 13)).toBe(false);
    expect(isJump({ readThrough: 12, extra: [] }, 5)).toBe(false);
    expect(isJump({ readThrough: 0, extra: [] }, 20)).toBe(true);
    expect(isJump({ readThrough: 0, extra: [] }, 1)).toBe(false);
  });
});

test("offset converts between the site's numbers and the work's", () => {
  expect(toWorkNumber({ offset: 21 }, 28)).toBe(7);
  expect(toSiteNumber({ offset: 21 }, 7)).toBe(28);
});

test("a work being read with nothing left is up to date", () => {
  expect(groupOf(makeWork({ state: "reading", readThrough: 12, total: 12 }))).toBe("upToDate");
  expect(groupOf(makeWork({ state: "reading", readThrough: 11, total: 12 }))).toBe("reading");
  expect(groupOf(makeWork({ state: "paused", readThrough: 12, total: 12 }))).toBe("paused");
});

describe("resumeTarget", () => {
  const chapters = [7, 8].map((n) => ({ n, url: `https://a.test/w/${n}` }));
  const source = makeSource({ chapters });

  test("opens the unfinished chapter", () => {
    const position = {
      chapter: 8,
      page: 3,
      pages: 20,
      ratio: 0.1,
      url: "https://a.test/w/8",
      siteId: "site",
      at: 1,
    };
    const work = makeWork({ readThrough: 7, position, sources: [source] });
    expect(resumeTarget(work)?.kind).toBe("position");
    expect(resumeTarget({ ...work, readThrough: 8 })?.kind).toBe("last");
  });

  test("then the next chapter, the last read one, or the page of the work", () => {
    const at = (readThrough: number) =>
      resumeTarget(makeWork({ readThrough, sources: [source] }))?.kind;
    expect(at(7)).toBe("next");
    expect(at(8)).toBe("last");
    expect(at(3)).toBe("work");
    expect(resumeTarget(makeWork({ sources: [] }))).toBeNull();
  });
});
