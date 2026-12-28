import { describe, expect, test } from "bun:test";
import { EMPTY_LIBRARY, type Position, type Work } from "../model";
import { EMPTY_TAB, type TabState } from "../tab-state";
import { makeAnalysis, makeSite, makeSource, makeWork } from "../test-utils";
import { decideProgress, decideRead, type PageProgress, skippedChapters } from "./counting";
import { openTarget } from "./open-target";
import { hostOf, isScriptable, originPattern } from "./origins";
import { jumpToken, type PageContext } from "./questions";
import { reconcileTab } from "./reconcile";

const url = "https://a.test/w/8";
const position: Position = {
  chapter: 8,
  page: 4,
  pages: 10,
  ratio: 0.4,
  url,
  siteId: "site",
  at: 1,
};
const contextOf = (work: Partial<Work> = {}, tab: Partial<TabState> = {}): PageContext => ({
  library: {
    ...EMPTY_LIBRARY,
    sites: [makeSite()],
    works: { work: makeWork({ readThrough: 7, ...work }) },
  },
  settings: { offer: "pages" },
  site: makeSite(),
  tab: {
    ...EMPTY_TAB,
    url,
    analysis: makeAnalysis(),
    siteId: "site",
    workId: "work",
    chapter: 8,
    ...tab,
  },
  memory: { dismissed: [], noZone: [], separated: [] },
  now: 100,
});
const at = (over: Partial<PageProgress> = {}): PageProgress => ({
  url,
  page: 5,
  pages: 10,
  ratio: 0.5,
  end: false,
  ...over,
});

describe("progress in a chapter", () => {
  test("saves the position, then the chapter at its end", () => {
    const decision = decideProgress(contextOf(), at());
    expect(decision?.tab).toMatchObject({ page: 5, pages: 10 });
    expect(decision?.position).toMatchObject({
      type: "setPosition",
      position: { chapter: 8, page: 5 },
    });
    expect(decision?.read).toBeNull();
    const end = decideProgress(contextOf(), at({ page: 10, end: true }));
    expect(end?.read).toEqual({ type: "readChapters", id: "work", siteId: "site", chapters: [8] });
    expect(end?.position).toBeNull();
  });

  test("writes nothing when nothing moved", () => {
    expect(
      decideProgress(contextOf({ position }), at({ page: 4, ratio: 0.4 }))?.position,
    ).toBeNull();
  });

  test("reading an old chapter again keeps the current position", () => {
    const again = decideProgress(contextOf({}, { chapter: 3 }), at({ end: true }));
    expect(again).toMatchObject({ position: null, read: null });
  });

  test.each([
    ["just a look", { peek: true }],
    ["skipped chapters not confirmed", { chapter: 12 }],
    ["unknown chapter", { chapter: null }],
  ])("counts nothing: %s", (_name, tab) => {
    const context = contextOf({}, tab);
    expect(decideProgress(context, at({ end: true }))).toMatchObject({
      position: null,
      read: null,
    });
    expect(decideRead(context, url)).toBeNull();
  });

  test("ignores a page already left", () => {
    expect(decideProgress(contextOf(), at({ url: "https://a.test/w/7" }))).toBeNull();
    expect(decideRead(contextOf(), "https://a.test/w/7")).toBeNull();
  });

  test("a chapter far from the start does not mark the ones before", () => {
    const asking = contextOf({ readThrough: 0 }, { chapter: 40 });
    expect(decideRead(asking, url)).toBeNull();
    // The question was closed: only this chapter counts.
    const memory = { ...asking.memory, dismissed: [jumpToken("work", 40)] };
    expect(decideRead({ ...asking, memory }, url)).toEqual({
      type: "readChapters",
      id: "work",
      siteId: "site",
      chapters: [40],
    });
  });

  test("offers an unknown work after a few pages, or part of a text", () => {
    const context = contextOf({ title: "Else", sources: [] }, { workId: null, chapter: null });
    expect(decideProgress(context, at({ page: 2 }))?.tab.toast).toBeNull();
    expect(decideProgress(context, at({ page: 3 }))?.tab.toast).toEqual({ kind: "newWork" });
    const text = at({ page: 0, pages: 0, ratio: 0.3 });
    expect(decideProgress(context, text)?.tab.toast).toEqual({ kind: "newWork" });
  });
});

test("chapters in between", () => {
  const skipped = (readThrough: number, chapter: number) =>
    skippedChapters(makeWork({ readThrough }), chapter);
  expect(skipped(12, 20)).toEqual([13, 14, 15, 16, 17, 18, 19]);
  expect(skipped(12.5, 14.5)).toEqual([13, 14]);
  expect(skipped(12, 13)).toEqual([]);
  expect(skipped(12, 5)).toEqual([]);
});

describe("openTarget", () => {
  const chapters = [{ n: 13, url: "https://a.test/w/13" }];
  const work = makeWork({
    readThrough: 7,
    position,
    sources: [makeSource({ offset: 5, chapters })],
  });

  test("resumes at the saved page, or at the start", () => {
    expect(openTarget(work, {})).toEqual({
      url,
      opening: { workId: "work", kind: "position", page: 4, ratio: 0.4 },
    });
    expect(openTarget(work, { fromStart: true })?.opening).toMatchObject({ page: 0, ratio: 0 });
  });

  test("finds a chapter with the numbers of the site", () => {
    const other = { ...work, position: null };
    expect(openTarget(other, { chapter: 8 })?.url).toBe("https://a.test/w/13");
    expect(openTarget(other, { chapter: 9 })).toBeNull();
    expect(openTarget(other, { chapter: 8, siteId: "b" })).toBeNull();
  });

  test("only opens web addresses", () => {
    const bad = makeWork({ sources: [makeSource({ url: "javascript:alert(1)" })] });
    expect(openTarget(bad, {})).toBeNull();
  });
});

describe("reconcileTab", () => {
  const { library, tab } = contextOf();

  test("changes nothing when the library still says the same", () => {
    expect(reconcileTab(tab, library)).toBe(tab);
  });

  test("forgets a removed work and the toast about it", () => {
    const toast = { kind: "added", workId: "work", undo: null } as const;
    expect(reconcileTab({ ...tab, toast }, { ...library, works: {} })).toMatchObject({
      workId: null,
      chapter: null,
      toast: null,
    });
  });

  test("recognises a work added from the panel and drops the offer", () => {
    const unknown = { ...tab, workId: null, chapter: null, toast: { kind: "newWork" } as const };
    expect(reconcileTab(unknown, library)).toMatchObject({
      workId: "work",
      chapter: 8,
      toast: null,
    });
  });

  test("forgets a disabled site", () => {
    const sites = [makeSite({ enabled: false })];
    expect(reconcileTab(tab, { ...library, sites })).toMatchObject({ siteId: null, workId: null });
  });
});

test("origins", () => {
  expect(originPattern("http://127.0.0.1:4321")).toBe("http://127.0.0.1/*");
  expect(originPattern("https://www.a.test")).toBe("https://www.a.test/*");
  expect(hostOf("https://www.a.test:81")).toBe("a.test:81");
  expect(isScriptable("https://a.test/x")).toBe(true);
  expect(isScriptable("https://chromewebstore.google.com/detail/x")).toBe(false);
  expect(isScriptable("https://addons.mozilla.org/fr/")).toBe(false);
  expect(isScriptable("https://addons.opera.com/fr/extensions/")).toBe(false);
  expect(isScriptable("chrome://extensions")).toBe(false);
  expect(isScriptable(undefined)).toBe(false);
});
