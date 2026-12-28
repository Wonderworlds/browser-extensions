import { describe, expect, test } from "bun:test";
import { applyCommand } from "../commands";
import { EMPTY_LIBRARY, type Library, type PageAnalysis, type Site, type Work } from "../model";
import { EMPTY_TAB, type TabState } from "../tab-state";
import { makeAnalysis, makeSite, makeSource, makeWork } from "../test-utils";
import { decidePage, type PageOptions } from "./pages";
import {
  chapterToken,
  followQuestion,
  jumpToken,
  type Memory,
  offerToken,
  type PageContext,
  pageQuestion,
  siteQuestion,
} from "./questions";

const libraryOf = (works: Work[] = [], over: Partial<Library> = {}): Library => ({
  ...EMPTY_LIBRARY,
  sites: [makeSite(), makeSite({ id: "b", name: "b.test", origins: ["https://b.test"] })],
  works: Object.fromEntries(works.map((work) => [work.id, work])),
  ...over,
});
const MEMORY: Memory = { dismissed: [], noZone: [], separated: [] };

interface Given {
  library?: Library;
  site?: Site | null;
  tab?: Partial<TabState>;
  memory?: Partial<Memory>;
  offer?: PageContext["settings"]["offer"];
}
const contextOf = ({ library = libraryOf(), site, tab, memory, offer = "open" }: Given = {}) => ({
  library,
  settings: { offer },
  site: site === undefined ? makeSite() : site,
  tab: { ...EMPTY_TAB, ...tab },
  memory: { ...MEMORY, ...memory },
  now: 100,
});
const see = (given: Given = {}, page: Partial<PageAnalysis> = {}, options?: PageOptions) => {
  const context = contextOf(given);
  const decision = decidePage(context, makeAnalysis(page), options);
  const library = decision.commands.reduce(
    (next, command) => applyCommand(next, command, 100),
    context.library,
  );
  return { ...decision, library, toast: decision.tab.toast };
};
/** State of a tab that already shows the page of `makeAnalysis`. */
const shown = (over: Partial<TabState> = {}): Partial<TabState> => ({
  url: "https://a.test/w/8",
  analysis: makeAnalysis(),
  siteId: "site",
  ...over,
});
const reading = (over: Partial<Work> = {}) => makeWork({ readThrough: 7, ...over });

describe("site not followed", () => {
  test("nothing is kept about the page", () => {
    const { tab, commands } = see({ site: null });
    expect(tab).toMatchObject({ analysis: null, siteId: null, toast: null });
    expect(commands).toEqual([]);
  });

  test("the page is known while the user is asked about its site", () => {
    const toast = { kind: "askSite", origin: "https://a.test" } as const;
    expect(see({ site: null, tab: { toast } }).tab).toMatchObject({
      toast,
      analysis: { key: "/w" },
    });
    const other = { kind: "askSite", origin: "https://c.test" } as const;
    expect(see({ site: null, tab: { toast: other } }).tab).toMatchObject({
      toast: null,
      analysis: null,
    });
  });
});

describe("unknown work", () => {
  test("is offered at once, after some pages, or never", () => {
    expect(see({ offer: "open" }).toast).toEqual({ kind: "newWork" });
    expect(see({ offer: "never" }).toast).toBeNull();
    const first = see({ offer: "pages" });
    expect(first.toast).toBeNull();
    expect(first.follow).toBe(true);
    const again = see({ offer: "pages", tab: first.tab });
    expect(again.toast).toBeNull(); // Same address: not a second page.
    const second = see(
      { offer: "pages", tab: first.tab },
      { url: "https://a.test/w/9", chapter: 9 },
    );
    expect(second.toast).toEqual({ kind: "newWork" });
  });

  test("asks for the title when the page has none", () => {
    expect(see({}, { title: null }).toast).toEqual({ kind: "unknownTitle" });
    const toast = { kind: "unknownTitle" } as const;
    expect(see({ tab: shown({ toast }) }).toast).toEqual({ kind: "newWork" });
  });

  test("is not offered on other pages, nor when refused or closed", () => {
    expect(see({}, { kind: "other" }).toast).toBeNull();
    expect(see({ memory: { dismissed: [offerToken("site", "/w")] } }).toast).toBeNull();
    const ignored = { id: "i", title: "", siteId: "b", key: "/x", externalIds: { al: "1" }, at: 1 };
    const library = libraryOf([], { ignored: [ignored] });
    expect(see({ library }, { externalIds: { al: "1" } }).toast).toBeNull();
    const here = libraryOf([], { ignored: [{ ...ignored, siteId: "site", key: "/w" }] });
    expect(see({ library: here }, {}, { force: true }).toast).toBeNull();
  });

  test("the user can ask for it", () => {
    const given = { offer: "never", memory: { dismissed: [offerToken("site", "/w")] } } as const;
    expect(see(given, {}, { force: true }).toast).toEqual({ kind: "newWork" });
  });

  test("a site just added says so when the page has no work", () => {
    const page = { kind: "other", key: null } as const;
    expect(see({}, page, { siteAdded: true }).toast).toEqual({ kind: "siteAdded", host: "a.test" });
  });
});

describe("work known on another site", () => {
  const elsewhere = (over: Partial<Work> = {}) =>
    reading({ sources: [makeSource({ siteId: "b" })], ...over });

  test("same title: asks", () => {
    expect(see({ library: libraryOf([elsewhere()]), offer: "never" }).toast).toEqual({
      kind: "sameWork",
      workId: "work",
      reason: "title",
    });
  });

  test("several works: asks which one", () => {
    const library = libraryOf([elsewhere(), elsewhere({ id: "w2" })]);
    expect(see({ library }).toast).toEqual({ kind: "severalWorks", workIds: ["work", "w2"] });
  });

  test("shared identifier: links without asking, even with another title", () => {
    const library = libraryOf([elsewhere({ title: "Else", externalIds: { al: "1" } })]);
    const { toast, tab, library: after } = see({ library }, { externalIds: { al: "1" } });
    expect(toast).toEqual({ kind: "autoLinked", workId: "work", undo: null });
    expect(tab).toMatchObject({ workId: "work", chapter: 8 });
    expect(after.works["work"]?.sources.map((source) => source.siteId)).toEqual(["b", "site"]);
  });

  test("never compares again two works said to be different", () => {
    const separated = [{ workId: "work", siteId: "site", key: "/w" }];
    expect(see({ library: libraryOf([elsewhere()]), memory: { separated } }).toast).toEqual({
      kind: "newWork",
    });
  });

  test("chapters cut differently: asks before linking", () => {
    const library = libraryOf([elsewhere({ total: 100, externalIds: { al: "1" } })]);
    const { toast, commands, tab } = see({ library }, { total: 30, externalIds: { al: "1" } });
    expect(toast).toEqual({ kind: "numbering", workId: "work" });
    expect(commands).toEqual([]);
    expect(tab.workId).toBeNull();
  });

  test("the next step of a question survives a new analysis", () => {
    const toast = { kind: "numbering", workId: "work" } as const;
    expect(see({ library: libraryOf([elsewhere()]), tab: shown({ toast }) }).toast).toEqual(toast);
  });
});

describe("followed work", () => {
  test("learns from the page, in the work's numbers, without asking", () => {
    const work = reading({ sources: [makeSource({ offset: 5 })], readThrough: 2 });
    const { tab, library, toast } = see({ library: libraryOf([work]) }, { total: 20 });
    expect(toast).toBeNull();
    expect(tab).toMatchObject({ workId: "work", chapter: 3 });
    expect(library.works["work"]?.total).toBe(15);
    expect(library.works["work"]?.sources[0]?.chapters).toEqual([
      { n: 8, url: "https://a.test/w/8" },
    ]);
  });

  test("a page seen again changes nothing", () => {
    const first = see({ library: libraryOf([reading()]) });
    expect(see({ library: first.library, tab: first.tab }).library).toBe(first.library);
  });

  test("a chapter address with one page per address is learnt once", () => {
    const first = see({ library: libraryOf([reading()]) });
    const second = see({ library: first.library, tab: first.tab }, { url: "https://a.test/w/8/2" });
    expect(second.library).toBe(first.library);
  });

  test("asks about skipped chapters, once", () => {
    const library = libraryOf([reading()]);
    const page = { chapter: 12, url: "https://a.test/w/12" };
    const jump = { kind: "jump", workId: "work", lastRead: 7, chapter: 12 } as const;
    expect(see({ library }, page).toast).toEqual(jump);
    const memory = { dismissed: [jumpToken("work", 12)] };
    expect(see({ library, memory }, page).toast).toBeNull();
  });

  test("asks for the chapter, and remembers the answer when the page is read again", () => {
    const library = libraryOf([reading()]);
    expect(see({ library }, { chapter: null }).toast).toEqual({
      kind: "unknownChapter",
      workId: "work",
    });
    const tab = shown({ analysis: makeAnalysis({ chapter: 8 }) });
    expect(see({ library, tab }, { chapter: null }).tab.chapter).toBe(8);
    const memory = { dismissed: [chapterToken("https://a.test/w/8")] };
    expect(see({ library, memory }, { chapter: null }).toast).toBeNull();
  });

  test("reports a missing reading area once per site, only when pages are followed", () => {
    const library = libraryOf([reading()]);
    const page = { hasZone: false };
    expect(see({ library }, page)).toMatchObject({ toast: { kind: "noZone" }, follow: true });
    expect(see({ library, memory: { noZone: ["site"] } }, page).toast).toBeNull();
    const site = makeSite({ measure: "chapter" });
    expect(see({ library, site }, page)).toMatchObject({ toast: null, follow: false });
  });

  test("a message stays on the next page, a question does not", () => {
    const library = libraryOf([reading()]);
    const next = { url: "https://a.test/w/8b" };
    const finished = { kind: "finished", workId: "work", undo: "u", rate: false } as const;
    expect(see({ library, tab: shown({ toast: finished }) }, next).toast).toEqual(finished);
    const jump = { kind: "jump", workId: "work", lastRead: 1, chapter: 5 } as const;
    expect(see({ library, tab: shown({ toast: jump }) }, next).toast).toBeNull();
    // A question is more important than a message.
    const far = { url: "https://a.test/w/20", chapter: 20 };
    expect(see({ library, tab: shown({ toast: finished }) }, far).toast).toMatchObject({
      kind: "jump",
    });
  });

  test("the offer to rate stays on the next page, until another work is read", () => {
    const other = reading({ id: "other", sources: [makeSource({ key: "/other" })] });
    const library = libraryOf([reading(), other]);
    const toast = { kind: "caughtUp", workId: "work" } as const;
    const tab = shown({ toast });
    expect(see({ library, tab }, { url: "https://a.test/", kind: "other" }).toast).toEqual(toast);
    const page = { url: "https://a.test/other/8", key: "/other" };
    expect(see({ library, tab }, page).toast).toBeNull();
  });

  test("'just a look' ends with the chapter", () => {
    const library = libraryOf([reading()]);
    const tab = shown({ peek: true });
    expect(see({ library, tab }, { url: "https://a.test/w/8/2" }).tab.peek).toBe(true);
    expect(see({ library, tab }, { url: "https://a.test/w/9", chapter: 9 }).tab.peek).toBe(false);
  });
});

describe("page opened by the extension", () => {
  const library = libraryOf([reading()]);
  const opening = { workId: "work", kind: "position", page: 4, ratio: 0.4 } as const;

  test("scrolls to the saved page, then forgets it", () => {
    const { scrollTo, toast, tab } = see({ library, tab: { opening } });
    expect(scrollTo).toEqual({ page: 4, ratio: 0.4 });
    expect(toast).toEqual({ kind: "resumed", workId: "work", page: 4 });
    expect(tab.opening).toBeNull();
  });

  test("starts the chapter silently when asked", () => {
    const start = { ...opening, page: 0, ratio: 0 };
    const { scrollTo, toast } = see({ library, tab: { opening: start } });
    expect(scrollTo).toEqual({ page: 0, ratio: 0 });
    expect(toast).toBeNull();
  });

  test("last chapter: tells which one is next", () => {
    const last = { ...opening, kind: "last", page: null, ratio: null } as const;
    const page = { chapter: 7, url: "https://a.test/w/7" };
    expect(see({ library, tab: { opening: last } }, page).toast).toEqual({
      kind: "nextByButton",
      workId: "work",
      lastRead: 7,
      next: 8,
    });
  });

  test("a login page on the way does not lose the position", () => {
    expect(see({ library, tab: { opening } }, { kind: "other", key: null }).tab.opening).toEqual(
      opening,
    );
  });
});

describe("chapter missing on the site", () => {
  const page = { missing: true, key: null };
  const work = reading({ sources: [makeSource(), makeSource({ siteId: "b" })] });
  const toast = { kind: "missing", workId: "work", host: "a.test", otherSiteId: "b" } as const;

  test("offers another site when the extension opened the page or knew its address", () => {
    const opening = { workId: "work", kind: "next", page: null, ratio: null } as const;
    expect(see({ library: libraryOf([work]), tab: { opening } }, page).toast).toEqual(toast);
    const chapters = [{ n: 8, url: "https://a.test/w/8" }];
    const known = reading({ sources: [makeSource({ chapters })] });
    expect(see({ library: libraryOf([known]) }, page).toast).toEqual({
      ...toast,
      otherSiteId: null,
    });
  });

  test("says nothing about an unknown page", () => {
    expect(see({ library: libraryOf([work]) }, page).toast).toBeNull();
  });
});

test("a question postponed by a message is asked when it is closed", () => {
  const library = libraryOf([reading()]);
  const tab = shown({ workId: "work", chapter: 12 });
  expect(pageQuestion(contextOf({ library, tab }))).toMatchObject({ kind: "jump", chapter: 12 });
  const unknown = shown({ seen: { key: "/w", count: 1 } });
  expect(pageQuestion(contextOf({ tab: unknown, offer: "pages" }))).toBeNull();
  expect(pageQuestion(contextOf({ tab: { ...unknown, page: 3 }, offer: "pages" }))).toEqual({
    kind: "newWork",
  });
});

test("recognises a site that moved by the address of a work", () => {
  const library = libraryOf([reading()]);
  const page = (key: string) => makeAnalysis({ origin: "https://new.test", key });
  expect(siteQuestion(library, "https://new.test", page("/w"))).toEqual({
    kind: "siteMoved",
    origin: "https://new.test",
    siteId: "site",
    siteName: "a.test",
  });
  expect(siteQuestion(library, "https://new.test", page("/z")).kind).toBe("askSite");
  // Known but refused by the browser: only the permission is missing.
  expect(siteQuestion(library, "https://b.test", page("/w")).kind).toBe("askSite");
});

describe("a title known in another type", () => {
  const elsewhere = (over: Partial<Work> = {}) =>
    reading({ sources: [makeSource({ siteId: "b" })], typeId: "manga", ...over });
  const novels = (...works: Work[]) => ({
    ...libraryOf(works),
    sites: [makeSite({ typeId: "novel" })],
  });

  test("the work of the type of the site is the only one asked about", () => {
    const library = novels(elsewhere(), elsewhere({ id: "w2", typeId: "novel" }));
    expect(see({ library }).toast).toMatchObject({ kind: "sameWork", workId: "w2" });
  });

  test("asks, even with the same identifier", () => {
    const library = novels(elsewhere({ externalIds: { al: "1" } }));
    expect(see({ library }, { externalIds: { al: "1" } }).toast).toMatchObject({
      kind: "sameWork",
      workId: "work",
    });
  });

  test("asked from the panel, the question is the same", () => {
    const library = novels(elsewhere());
    const ask = (title: string) => followQuestion(library, makeAnalysis({ title }), "site");
    expect(ask("Work")).toMatchObject({ kind: "sameWork", workId: "work" });
    expect(ask("Unknown")).toEqual({ kind: "newWork" });
  });
});
