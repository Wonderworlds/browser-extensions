import { describe, expect, test } from "bun:test";
import { isLaterChapter, readAddress } from "./address";

const read = (path: string) => {
  const { kind, key, chapter } = readAddress(`https://a.test${path}`);
  return [kind, key, chapter];
};

describe("readAddress: chapters", () => {
  const cases: [string, string | null, number | null][] = [
    ["/title/x7k-iron-mist/1864292-chapter-1", "/x7k-iron-mist", 1],
    ["/title/x7k-iron-mist/99-chapter-10.5", "/x7k-iron-mist", 10.5],
    ["/manga/iron-mist/chapter-12", "/iron-mist", 12],
    ["/manga/iron-mist/chapter-12/", "/iron-mist", 12],
    ["/fr/manga/iron-mist/chapitre-12", "/iron-mist", 12],
    ["/series/iron-mist/12", "/iron-mist", 12],
    ["/series/iron-mist/12/3", "/iron-mist", 12],
    ["/series/iron-mist-3fa9/chapter/12", "/iron-mist-3fa9", 12],
    ["/iron-mist-chapter-12/", "/iron-mist", 12],
    ["/iron-mist-chapitre-12-5/", "/iron-mist", 12.5],
    ["/2024/05/iron-mist-chapter-12/", "/iron-mist", 12],
    ["/scans-vf/iron-mist-chapter-12", "/iron-mist", 12],
    ["/manga/iron-mist/iron-mist-chapter-12", "/iron-mist", 12],
    ["/novel/iron-mist/chapter-12-the-3-little-lanterns", "/novel/iron-mist", 12],
    ["/iron-mist/vol-2/ch-15", "/iron-mist", 15],
    ["/iron-mist-vol-2-ch-15", "/iron-mist", 15],
    ["/manga/iron-mist/v02/c015/4.html", "/iron-mist", 15],
    ["/read-online/Iron-Mist-chapter-1000-page-2.html", "/iron-mist", 1000],
    ["/the-last-chapter-3-chapter-12", "/the-last-chapter-3", 12],
    ["/fiction/12345/iron-mist/chapter/987654/chapter-12-mist", "/12345/iron-mist", 12],
    ["/viewer?title_no=95&episode_no=12", "?title_no=95", 12],
    ["/read/iron-mist?chapter=12", "/iron-mist", 12],
    ["/chapter/0b1e4c7a-aaaa-bbbb/1", null, null],
    ["/manga/iron-mist/100234", "/iron-mist", null],
    ["/manga/iron-mist/chapter-404", "/iron-mist", 404],
  ];
  for (const [path, key, chapter] of cases) {
    test(path, () => expect(read(path)).toEqual(["chapter", key, chapter]));
  }

  test("a webtoon-style address keeps the key of its list", () => {
    const chapter = readAddress(
      "https://a.test/en/fantasy/iron/ep-12/viewer?title_no=95&episode_no=14",
    );
    const work = readAddress("https://a.test/en/fantasy/iron/list?title_no=95");
    expect([chapter.key, chapter.chapter]).toEqual(["?title_no=95", 14]);
    expect([work.kind, work.key]).toEqual(["work", "?title_no=95"]);
  });
});

describe("readAddress: works", () => {
  const cases: [string, string][] = [
    ["/title/x7k-iron-mist", "/x7k-iron-mist"],
    ["/manga/iron-mist/", "/iron-mist"],
    ["/manga/Iron-Mist", "/iron-mist"],
    ["/series/iron-mist/chapters", "/iron-mist"],
    ["/novel/iron-mist", "/novel/iron-mist"],
    ["/fiction/12345/iron-mist", "/12345/iron-mist"],
  ];
  for (const [path, key] of cases) {
    test(path, () => expect(read(path)).toEqual(["work", key, null]));
  }
});

describe("readAddress: other pages", () => {
  for (const path of [
    "/",
    "/manga",
    "/manga/page/2",
    "/genres/action",
    "/search?chapter=12",
    "/news/2024/05/iron-mist-chapter-12-is-out",
    "/iron-mist-chapter-1100-release-date-and-spoilers/",
    "/manga/genre/3",
    "/about",
    "/some-article",
  ]) {
    test(path, () => expect(read(path)).toEqual(["other", null, null]));
  }

  test("a year is not a chapter", () => {
    expect(readAddress("https://a.test/series/iron-mist/2024").chapter).toBeNull();
    expect(readAddress("https://a.test/comics/2024/12").chapter).toBeNull();
  });

  test("not a web address", () => {
    expect(readAddress("about:blank").kind).toBe("other");
    expect(readAddress("nonsense").kind).toBe("other");
  });
});

test("words after the number need a confirmation at the root only", () => {
  expect(readAddress("https://a.test/iron-mist-chapter-12-the-duel").loose).toBe(true);
  expect(readAddress("https://a.test/novel/iron-mist/chapter-12-the-duel").loose).toBe(false);
});

test("the path of the work is deduced from its chapters", () => {
  const path = (href: string) => readAddress(`https://a.test${href}`).workPath;
  expect(path("/fr/manga/iron-mist/vol-2/chapter-12")).toBe("/fr/manga/iron-mist");
  expect(path("/iron-mist-chapter-12")).toBeNull();
  expect(path("/read/iron-mist/12")).toBeNull();
});

test("isLaterChapter", () => {
  const at = (path: string) => `https://a.test${path}`;
  expect(isLaterChapter(at("/manga/a-b/chapter-1"), at("/manga/a-b/chapter-2"))).toBe(true);
  expect(isLaterChapter(at("/manga/a-b/chapter-2"), at("/manga/a-b/chapter-1"))).toBe(false);
  expect(isLaterChapter(at("/manga/a-b/chapter-1"), at("/manga/a-c/chapter-2"))).toBe(false);
  expect(isLaterChapter(at("/manga/a-b/chapter-1/1"), at("/manga/a-b/chapter-1/2"))).toBe(false);
});
