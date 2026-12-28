import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import { EMPTY_LIBRARY, type Library, type PageAnalysis, type Work } from "../model";
import { libraryItem, settings, tabStates } from "../storage";
import { EMPTY_TAB } from "../tab-state";
import { makeAnalysis, makeSite, makeSource, makeWork } from "../test-utils";
import { createBrowser, restoreBrowser, settled } from "./test-browser";

let world: ReturnType<typeof createBrowser>;
beforeEach(async () => {
  world = createBrowser();
  world.allowed.add("https://a.test/*");
  await settled();
});
afterEach(async () => {
  await settled();
  restoreBrowser();
});

const setLibrary = (works: Work[] = [], over: Partial<Library> = {}) =>
  libraryItem.setValue({
    ...EMPTY_LIBRARY,
    sites: [makeSite()],
    works: Object.fromEntries(works.map((work) => [work.id, work])),
    ...over,
  });
const chapter = (n: number, over: Partial<PageAnalysis> = {}) =>
  makeAnalysis({ chapter: n, url: `https://a.test/w/${n}`, ...over });
const workOf = async (id = "work") => (await world.library()).works[id];
const openTab = async (analysis = chapter(8)) => {
  const tabId = world.addTab(analysis.url);
  return { tabId, answer: await world.load(tabId, analysis) };
};
const progress = (n: number, over: object = {}) => ({
  url: `https://a.test/w/${n}`,
  page: 5,
  pages: 10,
  ratio: 0.5,
  end: false,
  ...over,
});

describe("senders", () => {
  test("a content script cannot act as a page of the extension", async () => {
    await setLibrary([makeWork()]);
    const { tabId } = await openTab();
    const command = { type: "removeWorks", ids: ["work"] };
    await expect(world.fromPage(tabId, "library.run", command)).rejects.toThrow("refused");
    expect(await workOf()).toBeDefined();
  });

  test("a content script only speaks for its own page", async () => {
    await setLibrary();
    const tabId = world.addTab("https://evil.test/");
    await expect(world.fromPage(tabId, "page.seen", chapter(8))).rejects.toThrow("refused");
    const inFrame = { url: "https://a.test/w/8", frameId: 2 };
    await expect(world.fromPage(tabId, "page.seen", chapter(8), inFrame)).rejects.toThrow(
      "refused",
    );
    await expect(world.fromFrame(tabId, "page.seen", chapter(8))).rejects.toThrow("refused");
  });

  test("tab.id is only known by a frame of a page", async () => {
    expect(await world.fromFrame(7, "tab.id")).toBe(7);
  });
});

describe("following a site", () => {
  const page = chapter(8, { url: "https://new.test/w/8", origin: "https://new.test" });

  test("icon, permission, then the work of the page", async () => {
    const tabId = world.addTab(page.url, { analysis: page });
    world.events.clicked.emit({ id: tabId, url: page.url });
    await settled();
    expect(await world.state(tabId)).toMatchObject({
      toast: { kind: "askSite", origin: "https://new.test" },
      panelOpen: false, // The library is empty: nothing to show.
    });
    expect(world.get(tabId).view).toEqual({ panel: "closed", toast: true, about: page.url });

    await world.fromFrame(tabId, "site.askPermission", { origin: "https://new.test" });
    expect(world.createWindow.mock.calls[0]?.[0].url).toEndWith(
      `/grant.html?origin=https%3A%2F%2Fnew.test&tab=${tabId}`,
    );

    const granted = { origin: "https://new.test", granted: true };
    await world.fromFrame(tabId, "site.granted", granted);
    // The message is not enough: the browser did not allow it.
    expect((await world.state(tabId)).toast).toEqual({
      kind: "siteDenied",
      origin: "https://new.test",
    });
    expect((await world.library()).sites).toEqual([]);

    world.allowed.add("https://new.test/*");
    await world.fromFrame(tabId, "site.granted", granted);
    await settled();
    expect((await world.library()).sites).toMatchObject([
      { name: "new.test", origins: ["https://new.test"], enabled: true },
    ]);
    expect(world.registered).toMatchObject([{ id: "page", matches: ["https://new.test/*"] }]);
    expect((await world.state(tabId)).toast).toEqual({ kind: "newWork" });
  });

  test("the type chosen for the site goes through the permission window, then is kept", async () => {
    const origin = "https://new.test";
    const tabId = world.addTab(page.url, { analysis: page });
    await world.fromFrame(tabId, "site.askPermission", { origin, typeId: "novel" });
    expect(world.createWindow.mock.calls[0]?.[0].url).toEndWith("&type=novel");
    await world.fromFrame(tabId, "site.granted", { origin, granted: false, typeId: "novel" });
    const denied = { kind: "siteDenied", origin, typeId: "novel" } as const;
    expect((await world.state(tabId)).toast).toEqual(denied);
    world.allowed.add(`${origin}/*`);
    await world.fromFrame(tabId, "site.granted", { origin, granted: true, typeId: "novel" });
    expect((await world.library()).sites[0]?.typeId).toBe("novel");
  });

  test("a type that does not exist is not given to the site", async () => {
    const tabId = world.addTab(page.url, { analysis: page });
    world.allowed.add("https://new.test/*");
    const granted = { origin: "https://new.test", granted: true, typeId: "gone" };
    await world.fromFrame(tabId, "site.granted", granted);
    expect((await world.library()).sites[0]?.typeId).toBeNull();
  });

  test("a second click closes the panel and the question", async () => {
    await setLibrary([makeWork()]);
    const tabId = world.addTab(page.url, { analysis: { ...page, key: "/other" } });
    const click = async () => {
      world.events.clicked.emit({ id: tabId, url: page.url });
      await settled();
    };
    await click();
    expect(world.get(tabId).view).toEqual({ panel: "floating", toast: true, about: page.url });
    await click();
    expect(world.get(tabId).view).toEqual({ panel: "closed", toast: false, about: null });
  });

  test("a site that moved keeps its works", async () => {
    await setLibrary([makeWork({ readThrough: 7 })]);
    const tabId = world.addTab(page.url, { analysis: page });
    world.events.clicked.emit({ id: tabId, url: page.url });
    await settled();
    expect((await world.state(tabId)).toast).toMatchObject({ kind: "siteMoved", siteId: "site" });
    const moved = { origin: "https://new.test", siteId: "site" };
    await world.fromFrame(tabId, "site.granted", { ...moved, granted: false });
    expect((await world.library()).sites[0]?.origins).toEqual(["https://a.test"]);
    world.allowed.add("https://new.test/*");
    await world.fromFrame(tabId, "site.granted", { ...moved, granted: true });
    expect(await world.state(tabId)).toMatchObject({ workId: "work", chapter: 8 });
  });

  test("a page that cannot be scripted opens the browser's panel at once", () => {
    world.events.clicked.emit({ id: 1, url: "chrome://extensions" });
    expect(world.openPanel).toHaveBeenCalledWith({ tabId: 1 });
  });

  test("a permission given back in the browser follows the open tabs again", async () => {
    await setLibrary([makeWork({ readThrough: 7 })], {
      sites: [makeSite({ origins: ["https://new.test"] })],
    });
    const tabId = world.addTab(page.url, { analysis: page, alive: true });
    world.allowed.add("https://new.test/*");
    world.events.added.emit({ origins: ["https://new.test/*"] });
    await settled();
    expect((await world.state(tabId)).workId).toBe("work");
  });

  test("a permission removed in the browser stops the site", async () => {
    await setLibrary([makeWork({ readThrough: 7 })]);
    const { tabId } = await openTab();
    expect((await world.state(tabId)).workId).toBe("work");
    world.allowed.clear();
    world.events.removed.emit({});
    await settled();
    expect(await world.state(tabId)).toEqual(EMPTY_TAB);
    expect(world.registered).toEqual([]);
    await world.fromPage(tabId, "page.seen", chapter(9));
    expect((await world.state(tabId)).workId).toBeNull();
  });
});

describe("reading area not found", () => {
  const page = chapter(8, { hasZone: false });

  test("the element shown by the user is saved for the site", async () => {
    await setLibrary([makeWork({ readThrough: 7 })]);
    const { tabId } = await openTab(page);
    expect((await world.state(tabId)).toast).toEqual({ kind: "noZone", siteId: "site" });
    const picked = { target: "zone", selector: "#pages", text: "", image: null, number: null };
    await world.fromPage(tabId, "page.picked", picked);
    expect((await world.state(tabId)).picked).toBeNull(); // Not asked: ignored.
    expect(await world.fromFrame(tabId, "page.pick", { target: "zone" })).toBe(true);
    await world.fromPage(tabId, "page.picked", picked);
    world.get(tabId).analysis = { ...page, hasZone: true };
    await world.fromFrame(tabId, "page.savePick", {});
    expect((await world.library()).sites[0]?.selectors).toEqual({ zone: "#pages" });
    expect((await world.state(tabId)).toast).toBeNull();
  });

  test("or chapters are counted when they stay open", async () => {
    await setLibrary([makeWork({ readThrough: 7 })]);
    const { tabId } = await openTab(page);
    jest.useFakeTimers();
    try {
      const patch = { measure: "chapter" };
      await world.fromFrame(tabId, "library.run", { type: "editSite", id: "site", patch });
      await world.fromPage(tabId, "page.seen", page);
      expect((await world.state(tabId)).toast).toBeNull();
      jest.advanceTimersByTime(10_000);
    } finally {
      jest.useRealTimers();
    }
    await settled();
    expect((await workOf())?.readThrough).toBe(8);
  });
});

describe("following a work", () => {
  const given = { title: "Work", cover: null, chapter: 8, total: 20, previousRead: true };

  test("adds it with the previous chapters, without duplicate, and can be undone", async () => {
    await setLibrary();
    const { tabId } = await openTab();
    const { workId } = (await world.fromFrame(tabId, "work.follow", given)) as { workId: string };
    expect(await workOf(workId)).toMatchObject({
      readThrough: 7,
      total: 20,
      state: "reading",
      position: { chapter: 8, url: "https://a.test/w/8" },
    });
    const { toast, chapter: shown } = await world.state(tabId);
    expect(toast).toMatchObject({ kind: "added", workId });
    expect(shown).toBe(8);
    expect(await world.fromFrame(tabId, "work.follow", given)).toEqual({ workId });
    expect(Object.keys((await world.library()).works)).toEqual([workId]);

    const undo = toast && "undo" in toast ? toast.undo : null;
    expect(await world.fromFrame(tabId, "library.undo", { undo })).toBe(true);
    expect((await world.library()).works).toEqual({});
    expect(await world.state(tabId)).toMatchObject({ workId: null, toast: null });
    expect(await world.fromFrame(tabId, "library.undo", { undo })).toBe(false);
  });

  test("gives the type of the site, unless another one is chosen", async () => {
    const follow = async (typeId?: string | null) => {
      await setLibrary([], { sites: [makeSite({ typeId: "webtoon" })] });
      const { tabId } = await openTab();
      const data = typeId === undefined ? given : { ...given, typeId };
      const { workId } = (await world.fromFrame(tabId, "work.follow", data)) as { workId: string };
      return (await workOf(workId))?.typeId;
    };
    expect(await follow()).toBe("webtoon");
    expect(await follow("novel")).toBe("novel");
    expect(await follow(null)).toBeNull();
  });

  test("is not offered again just after being undone", async () => {
    await setLibrary();
    await settings.setValue({ ...(await settings.getValue()), offer: "open" });
    const { tabId } = await openTab();
    expect((await world.state(tabId)).toast?.kind).toBe("newWork");
    await world.fromFrame(tabId, "work.follow", given);
    const { toast } = await world.state(tabId);
    await world.fromFrame(tabId, "library.undo", { undo: toast && "undo" in toast && toast.undo });
    expect((await world.library()).works).toEqual({});
    await world.load(tabId, chapter(9));
    expect((await world.state(tabId)).toast).toBeNull();
  });

  test("ignoring it is remembered", async () => {
    await setLibrary();
    const { tabId } = await openTab();
    await world.fromFrame(tabId, "work.ignore", {});
    expect((await world.state(tabId)).toast).toMatchObject({ kind: "ignored", title: "Work" });
    await world.fromFrame(tabId, "toast.show", { toast: null });
    await world.load(tabId, chapter(9));
    await world.load(tabId, chapter(10));
    expect((await world.state(tabId)).toast).toBeNull();
  });

  test("closing the offer means not now, in this tab", async () => {
    await settings.setValue({
      theme: "system",
      language: "fr",
      docked: false,
      offer: "open",
      askRating: true,
    });
    await setLibrary();
    const { tabId } = await openTab();
    expect((await world.state(tabId)).toast).toEqual({ kind: "newWork" });
    await world.fromFrame(tabId, "toast.show", { toast: null });
    await world.load(tabId, chapter(9));
    expect((await world.state(tabId)).toast).toBeNull();
    const other = await openTab(chapter(9));
    expect((await world.state(other.tabId)).toast).toEqual({ kind: "newWork" });
  });

  test("links to a work with other chapter numbers", async () => {
    const source = makeSource({ siteId: "b" });
    await setLibrary([makeWork({ readThrough: 50, total: 100, sources: [source] })]);
    const { tabId } = await openTab(chapter(21, { total: 40 }));
    await world.fromFrame(tabId, "work.link", { workId: "work" });
    expect((await world.state(tabId)).toast).toEqual({ kind: "numbering", workId: "work" });
    await world.fromFrame(tabId, "work.link", { workId: "work", sameAs: 20 });
    expect(await world.state(tabId)).toMatchObject({ workId: "work", chapter: 51 });
    expect((await workOf())?.sources.at(-1)).toMatchObject({ siteId: "site", offset: -30 });
  });

  test("separating an automatic link undoes it for good", async () => {
    const externalIds = { al: "1" };
    await setLibrary([makeWork({ externalIds, sources: [makeSource({ siteId: "b" })] })]);
    const { tabId } = await openTab(chapter(1, { externalIds }));
    expect((await world.state(tabId)).toast).toMatchObject({ kind: "autoLinked" });
    await world.fromFrame(tabId, "work.separate", {});
    expect((await world.state(tabId)).toast).toEqual({ kind: "newWork" });
    expect((await workOf())?.sources).toHaveLength(1);
    await world.load(tabId, chapter(2, { externalIds }));
    expect((await world.state(tabId)).workId).toBeNull();
  });
});

describe("reading", () => {
  test("saves the position, then the chapter", async () => {
    await setLibrary([makeWork({ readThrough: 7 })]);
    const { tabId, answer } = await openTab();
    expect(answer).toEqual({ scrollTo: null, follow: true });
    await world.fromPage(tabId, "page.progress", progress(8));
    await world.fromPage(tabId, "page.progress", progress(8, { page: 6 }));
    // The second one waits: storage is written every few seconds at most.
    expect((await workOf())?.position).toMatchObject({ chapter: 8, page: 5 });
    expect((await world.state(tabId)).page).toBe(6);
    await world.fromPage(tabId, "page.progress", progress(8, { page: 10, end: true }));
    expect(await workOf()).toMatchObject({ readThrough: 8, position: null });
  });

  test("the last seconds are saved when the tab is closed", async () => {
    await setLibrary([makeWork({ readThrough: 7 })]);
    const { tabId } = await openTab();
    await world.fromPage(tabId, "page.progress", progress(8));
    await world.fromPage(tabId, "page.progress", progress(8, { page: 6 }));
    world.events.tabRemoved.emit(tabId);
    await settled();
    expect((await workOf())?.position?.page).toBe(6);
    expect(await tabStates.getValue()).toEqual({});
  });

  test("the last chapter ends the work; undoing keeps the chapter read", async () => {
    const source = makeSource({ total: 8, complete: true });
    await setLibrary([makeWork({ readThrough: 7, total: 8, sources: [source] })]);
    const { tabId } = await openTab();
    await world.fromPage(tabId, "page.next", { url: "https://a.test/w/8" });
    expect((await workOf())?.state).toBe("done");
    const { toast } = await world.state(tabId);
    expect(toast).toMatchObject({ kind: "finished", workId: "work", rate: true });
    const undo = toast && "undo" in toast ? toast.undo : null;
    await world.fromFrame(tabId, "library.undo", { undo });
    expect(await workOf()).toMatchObject({ state: "reading", readThrough: 8 });
  });

  test("the last published chapter offers to rate the work, only once", async () => {
    const works = (over: Partial<Work> = {}) => [
      makeWork({ readThrough: 7, total: 8, sources: [makeSource({ total: 8 })], ...over }),
    ];
    const toastAfterReading = async () => {
      const { tabId } = await openTab();
      await world.fromPage(tabId, "page.next", { url: "https://a.test/w/8" });
      return (await world.state(tabId)).toast;
    };
    await setLibrary(works());
    expect(await toastAfterReading()).toEqual({ kind: "caughtUp", workId: "work" });
    expect(await workOf()).toMatchObject({ readThrough: 8, ratingAsked: true });
    await setLibrary(works({ ratingAsked: true }));
    expect(await toastAfterReading()).toBeNull();
    await setLibrary(works({ rating: 4 }));
    expect(await toastAfterReading()).toBeNull();

    const before = await settings.getValue();
    await settings.setValue({ ...before, askRating: false });
    await setLibrary(works());
    expect(await toastAfterReading()).toBeNull();
    expect((await workOf())?.ratingAsked).toBe(false); // Offered if it is turned on again.
    await settings.setValue(before);
  });

  test("nothing is counted until the jump is answered", async () => {
    await setLibrary([makeWork({ readThrough: 7 })]);
    const { tabId } = await openTab(chapter(12));
    expect((await world.state(tabId)).toast).toMatchObject({ kind: "jump", lastRead: 7 });
    await world.fromPage(tabId, "page.progress", progress(12, { end: true }));
    expect((await workOf())?.extra).toEqual([]);
    await world.fromFrame(tabId, "reading.jump", { choice: "update" });
    expect((await workOf())?.readThrough).toBe(11);
    await world.fromPage(tabId, "page.next", { url: "https://a.test/w/12" });
    expect((await workOf())?.readThrough).toBe(12);
  });

  test("closing the jump counts only this chapter; a look counts nothing", async () => {
    await setLibrary([makeWork({ readThrough: 7 })]);
    const closed = await openTab(chapter(12));
    await world.fromFrame(closed.tabId, "toast.show", { toast: null });
    await world.fromPage(closed.tabId, "page.next", { url: "https://a.test/w/12" });
    expect(await workOf()).toMatchObject({ readThrough: 7, extra: [12] });
    const look = await openTab(chapter(20));
    await world.fromFrame(look.tabId, "reading.jump", { choice: "peek" });
    await world.fromPage(look.tabId, "page.next", { url: "https://a.test/w/20" });
    expect((await workOf())?.extra).toEqual([12]);
  });

  test("an old chapter is read again without losing the furthest one", async () => {
    await setLibrary([makeWork({ readThrough: 12 })]);
    const { tabId } = await openTab(chapter(3));
    expect((await world.state(tabId)).toast).toMatchObject({ kind: "jump", lastRead: 12 });
    await world.fromPage(tabId, "page.next", { url: "https://a.test/w/3" });
    expect((await workOf())?.reread).toBeNull(); // Not answered yet.

    await world.fromFrame(tabId, "reading.jump", { choice: "update" });
    expect((await world.state(tabId)).toast).toBeNull();
    await world.fromPage(tabId, "page.progress", progress(3));
    expect((await workOf())?.reread).toMatchObject({ chapter: 2, position: { chapter: 3 } });
    await world.fromPage(tabId, "page.next", { url: "https://a.test/w/3" });
    expect(await workOf()).toMatchObject({
      readThrough: 12,
      reread: { chapter: 3, position: null },
      history: [{ chapter: 3 }],
    });

    await world.load(tabId, chapter(4));
    expect((await world.state(tabId)).toast).toBeNull();
    await world.load(tabId, chapter(13));
    expect((await world.state(tabId)).toast).toMatchObject({ kind: "jump", lastRead: 3 });
    await world.fromFrame(tabId, "reading.jump", { choice: "update" });
    expect(await workOf()).toMatchObject({ readThrough: 12, reread: null });
  });

  test("a work without progress asks where the user is", async () => {
    await setLibrary([makeWork()]);
    const { tabId } = await openTab(chapter(8));
    expect((await world.state(tabId)).toast).toMatchObject({ kind: "jump", lastRead: 0 });
    await world.fromFrame(tabId, "reading.jump", { choice: "update" });
    expect((await workOf())?.readThrough).toBe(7);
  });

  test("the question closed is asked again when the chapter is opened again", async () => {
    await setLibrary([makeWork({ readThrough: 12 })]);
    const { tabId } = await openTab(chapter(3));
    await world.fromFrame(tabId, "toast.show", { toast: null });
    await world.load(tabId, chapter(3));
    expect((await world.state(tabId)).toast).toBeNull();
    await world.load(tabId, chapter(13));
    await world.load(tabId, chapter(3));
    expect((await world.state(tabId)).toast).toMatchObject({ kind: "jump" });
  });

  test("the chapter given by the user is counted", async () => {
    await setLibrary([makeWork({ readThrough: 7 })]);
    const { tabId } = await openTab(chapter(8, { chapter: null }));
    expect((await world.state(tabId)).toast).toMatchObject({ kind: "unknownChapter" });
    await world.fromFrame(tabId, "reading.chapter", { chapter: 8 });
    expect((await world.state(tabId)).toast).toBeNull();
    await world.fromPage(tabId, "page.next", { url: "https://a.test/w/8" });
    expect((await workOf())?.readThrough).toBe(8);
  });
});

describe("navigation", () => {
  const position = {
    chapter: 8,
    page: 4,
    pages: 10,
    ratio: 0.4,
    url: "https://a.test/w/8",
    siteId: "site",
    at: 1,
  };

  test("resumes at the saved page, and goes back", async () => {
    await setLibrary([makeWork({ readThrough: 7, position, lastReadAt: 1 })]);
    const tabId = world.addTab("https://news.test/", { title: "News" });
    const request = { workId: "work", newTab: false };
    expect(await world.fromFrame(tabId, "nav.openWork", request)).toBe(true);
    expect(world.get(tabId).url).toBe("https://a.test/w/8");
    expect(await world.load(tabId, chapter(8))).toEqual({
      scrollTo: { page: 4, ratio: 0.4 },
      follow: true,
    });
    await world.load(tabId, chapter(9));
    expect((await world.state(tabId)).back).toEqual({ url: "https://news.test/", title: "News" });
    await world.fromFrame(tabId, "nav.back", {});
    expect(world.get(tabId).url).toBe("https://news.test/");
    expect((await world.state(tabId)).back).toBeNull();
  });

  test("the way back is forgotten when the user stays", async () => {
    await setLibrary([makeWork({ readThrough: 7, position, lastReadAt: 1 })]);
    const tabId = world.addTab("https://news.test/", { title: "News" });
    await world.fromFrame(tabId, "nav.openWork", { workId: "work", newTab: false });
    await world.fromFrame(tabId, "nav.stay", {});
    expect((await world.state(tabId)).back).toBeNull();
    expect(world.get(tabId).url).toBe("https://a.test/w/8");
  });

  test("a new tab has no way back", async () => {
    await setLibrary([makeWork({ readThrough: 7, position })]);
    const tabId = world.addTab("https://news.test/");
    await world.fromFrame(tabId, "nav.openWork", { workId: "work", newTab: true });
    expect(world.get(tabId).url).toBe("https://news.test/");
    const created = [...world.tabs.keys()].at(-1) ?? 0;
    expect(await world.state(created)).toMatchObject({ back: null, opening: { page: 4 } });
  });

  test("the shortcut resumes the last work read", async () => {
    await setLibrary([
      makeWork({ position, lastReadAt: 5 }),
      makeWork({ id: "old", lastReadAt: 1 }),
      makeWork({ id: "done", lastReadAt: 9, state: "done" }),
    ]);
    const tabId = world.addTab("https://news.test/");
    world.events.command.emit("resume", { id: tabId });
    await settled();
    expect(world.get(tabId).url).toBe("https://a.test/w/8");
  });

  test("a page without content script forgets the previous one, not the panel", async () => {
    await setLibrary([makeWork({ readThrough: 7 })]);
    const { tabId } = await openTab();
    await world.fromFrame(tabId, "panel.show", {});
    Object.assign(world.get(tabId), { alive: false, url: "https://else.test/" });
    world.events.updated.emit(tabId, { status: "complete" });
    await settled();
    expect(await world.state(tabId)).toEqual({ ...EMPTY_TAB, panelOpen: true });
  });
});

describe("sites that change", () => {
  test("after a move, links open the new address", async () => {
    const site = makeSite({ origins: ["https://a.test", "https://new.test"] });
    const source = makeSource({ chapters: [{ n: 8, url: "https://a.test/w/8" }] });
    await setLibrary([makeWork({ readThrough: 7, sources: [source] })], { sites: [site] });
    const { tabId } = await openTab(chapter(3));
    await world.fromFrame(tabId, "nav.openWork", { workId: "work", newTab: false });
    expect(world.get(tabId).url).toBe("https://new.test/w/8");
  });

  test("a site removed then added again finds its works", async () => {
    await setLibrary([makeWork({ readThrough: 7 })], { sites: [] });
    const tabId = world.addTab("https://a.test/w/8", { analysis: chapter(8) });
    await world.fromFrame(tabId, "site.granted", { origin: "https://a.test", granted: true });
    expect(await world.state(tabId)).toMatchObject({ workId: "work", chapter: 8 });
  });

  test("the chapter corrected by the user survives a new analysis", async () => {
    await setLibrary();
    const { tabId } = await openTab(chapter(2));
    const given = { title: "Work", cover: null, chapter: 13, total: null, previousRead: true };
    await world.fromFrame(tabId, "work.follow", given);
    await world.load(tabId, chapter(2, { total: 20 }));
    expect((await world.state(tabId)).chapter).toBe(13);
    await world.load(tabId, chapter(3));
    expect((await world.state(tabId)).chapter).toBe(3);
  });

  test("a chapter read makes its site the one to open", async () => {
    await setLibrary([makeWork({ readThrough: 7 })]);
    const { tabId } = await openTab();
    await world.fromPage(tabId, "page.next", { url: "https://a.test/w/8" });
    expect((await workOf())?.sources[0]?.lastReadAt).not.toBeNull();
  });
});

describe("panel", () => {
  test("docking uses the browser's side panel in Chrome", async () => {
    await setLibrary();
    const { tabId } = await openTab();
    await world.fromFrame(tabId, "panel.show", {});
    expect(world.get(tabId).view?.panel).toBe("floating");
    await world.fromFrame(tabId, "panel.dock", { docked: true });
    await settled();
    expect(world.get(tabId).view?.panel).toBe("closed");
    await world.fromFrame(tabId, "panel.dock", { docked: false });
    await settled();
    expect(world.closePanel).toHaveBeenCalledWith({ windowId: 1 });
    expect(world.get(tabId).view?.panel).toBe("floating");
  });

  test("docked, the icon still offers to follow a new site", async () => {
    await setLibrary();
    await settings.setValue({ ...settings.fallback, docked: true });
    // Otherwise the browser keeps the click for itself.
    expect(world.setPanelBehavior).toHaveBeenLastCalledWith({ openPanelOnActionClick: false });
    const page = chapter(8, { url: "https://new.test/w/8", origin: "https://new.test" });
    const tabId = world.addTab(page.url, { analysis: page });
    world.sidePanels.add(1);
    const click = async () => {
      world.events.clicked.emit({ id: tabId, windowId: 1, url: page.url });
      await settled();
    };
    await click();
    expect((await world.state(tabId)).toast).toEqual({ kind: "askSite", origin: page.origin });
    expect(world.closePanel).not.toHaveBeenCalled();
    await click();
    expect((await world.state(tabId)).toast).toBeNull();
    expect(world.closePanel).toHaveBeenCalledWith({ windowId: 1 });
  });

  test("docked, the icon opens and closes the side panel on a followed site", async () => {
    await setLibrary();
    await settings.setValue({ ...settings.fallback, docked: true });
    const { tabId } = await openTab();
    const { toast } = await world.state(tabId);
    const click = async () => {
      world.events.clicked.emit({ id: tabId, windowId: 1, url: world.get(tabId).url });
      await settled();
    };
    await click();
    expect(world.openPanel).toHaveBeenCalledWith({ tabId });
    expect(world.closePanel).not.toHaveBeenCalled();
    world.sidePanels.add(1);
    await click();
    expect(world.closePanel).toHaveBeenCalledWith({ windowId: 1 });
    expect((await world.state(tabId)).toast).toEqual(toast);
  });

  test("the open panel comes back on the next page of the site", async () => {
    await setLibrary();
    const { tabId } = await openTab();
    await world.fromFrame(tabId, "panel.show", {});
    await world.load(tabId, chapter(9));
    expect(await world.fromPage(tabId, "page.view")).toMatchObject({ panel: "floating" });
  });
});

describe("storage", () => {
  test("parallel changes are all kept", async () => {
    await setLibrary([makeWork()]);
    const { tabId } = await openTab();
    await Promise.all(
      ["a", "b", "c"].map((label) =>
        world.fromFrame(tabId, "library.run", {
          type: "tagWorks",
          ids: ["work"],
          add: [label],
          remove: [],
        }),
      ),
    );
    expect((await workOf())?.tags).toEqual(["a", "b", "c"]);
  });

  test("an unreadable library is never overwritten", async () => {
    await libraryItem.raw.setValue({ works: "broken" });
    const command = { type: "addSaga", id: "s", title: "Saga" };
    await expect(world.fromFrame(1, "library.run", command)).rejects.toThrow("not valid");
    await settled();
    expect(await libraryItem.raw.getValue()).toEqual({ works: "broken" });
  });

  test("tab states of the previous browser session are dropped", async () => {
    await tabStates.setValue({ "1": { ...EMPTY_TAB, panelOpen: true } });
    await openTab();
    expect(Object.keys(await tabStates.getValue())).not.toContain("1");
  });
});

test("the tags of a work are read on its own page, once, and join the list when kept", async () => {
  await setLibrary([], { tags: [{ value: "sf", label: "SF" }] });
  const { tabId } = await openTab();
  const own = makeAnalysis({ kind: "work", url: "https://a.test/w", tags: ["Sci-Fi", "Drama"] });
  Object.assign(world.tabs.get(tabId) ?? {}, { pages: { "https://a.test/w": own } });
  expect(await world.fromFrame(tabId, "page.tags", {})).toEqual(["Sci-Fi", "Drama"]);
  expect(await world.fromFrame(tabId, "page.tags", {})).toEqual(["Sci-Fi", "Drama"]);
  const received = world.tabs.get(tabId)?.received ?? [];
  expect(received.filter(({ type }) => type === "content.learn")).toHaveLength(1);
  // A page that cannot be read is not the same as a page without tags.
  expect(await world.fromFrame(tabId, "page.tags", { url: "https://a.test/x" })).toBeNull();

  const given = { title: "Work", chapter: 8, total: null, cover: null, previousRead: true };
  await world.fromFrame(tabId, "work.follow", { ...given, tags: ["SF", "Drama"] });
  const { works, tags } = await world.library();
  expect(Object.values(works)[0]?.tags).toEqual(["sf", "drama"]);
  expect(tags.map(({ label }) => label)).toEqual(["SF", "Drama"]);
});

test("a question says which page it is about, a message does not", async () => {
  await setLibrary();
  const { tabId } = await openTab();
  await world.fromFrame(tabId, "toast.show", { toast: { kind: "newWork" } });
  expect(world.get(tabId).view).toMatchObject({ toast: true, about: "https://a.test/w/8" });
  const given = { title: "Work", chapter: 8, total: null, cover: null, previousRead: true };
  await world.fromFrame(tabId, "work.follow", given);
  expect(world.get(tabId).view).toMatchObject({ toast: true, about: null });
});

test("missing authors are read on the page of the work, once, and never replaced", async () => {
  const source = makeSource({ url: "https://a.test/w", total: 140 });
  const given = (authors: string[] | null) =>
    setLibrary([makeWork({ authors, sources: [source] })]);
  const own = makeAnalysis({ kind: "work", url: "https://a.test/w", authors: ["Mara Voss"] });
  const read = async () => {
    const analysis = chapter(8);
    const tabId = world.addTab(analysis.url, { pages: { "https://a.test/w": own } });
    await world.load(tabId, analysis);
    await settled();
    return world.get(tabId).received.filter(({ type }) => type === "content.learn").length;
  };
  await given([]);
  expect(await read()).toBe(0); // Emptied by the user.
  await given(null);
  expect(await read()).toBe(1);
  expect((await workOf())?.authors).toEqual(["Mara Voss"]);
  await given(null);
  expect(await read()).toBe(0); // Already asked in this session of the browser.
});
