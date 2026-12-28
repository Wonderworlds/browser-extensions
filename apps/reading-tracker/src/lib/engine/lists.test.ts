import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { libraryItemOf, listsItem, windowListsItem } from "../lists";
import { EMPTY_LIBRARY, type Library, type PageAnalysis, type Work } from "../model";
import { libraryItem } from "../storage";
import { makeAnalysis, makeSite, makeSource, makeWork } from "../test-utils";
import { createBrowser, restoreBrowser, settled } from "./test-browser";

/** Two windows: 1 shows the default list, 2 shows "evening". */

let world: ReturnType<typeof createBrowser>;
let evening = "";

const libraryOf = (works: Work[], over: Partial<Library> = {}): Library => ({
  ...EMPTY_LIBRARY,
  sites: [makeSite()],
  works: Object.fromEntries(works.map((work) => [work.id, work])),
  ...over,
});
const chapter = (n: number, over: Partial<PageAnalysis> = {}) =>
  makeAnalysis({ chapter: n, url: `https://a.test/w/${n}`, ...over });
const openTab = async (windowId: number, analysis = chapter(8)) => {
  const tabId = world.addTab(analysis.url, { windowId });
  await world.load(tabId, analysis);
  return tabId;
};
const progress = { url: "https://a.test/w/8", page: 5, pages: 10, ratio: 0.5, end: false };
const readNext = (tabId: number) =>
  world.fromPage(tabId, "page.next", { url: "https://a.test/w/8" });
const eveningLibrary = () => libraryItemOf(evening).getValue();
const readThrough = async () => [
  (await libraryItem.getValue()).works["mine"]?.readThrough,
  (await eveningLibrary()).works["hers"]?.readThrough,
];

beforeEach(async () => {
  world = createBrowser();
  world.allowed.add("https://a.test/*");
  await settled();
  const tabId = world.addTab("https://other.test/", { windowId: 2 });
  const created = await world.fromFrame(tabId, "list.create", { name: "Soirée" });
  evening = (created as { listId: string }).listId;
  await world.fromFrame(tabId, "list.choose", { listId: evening });
  await libraryItem.setValue(libraryOf([makeWork({ id: "mine", readThrough: 7 })]));
  await libraryItemOf(evening).setValue(libraryOf([makeWork({ id: "hers", readThrough: 7 })]));
  await settled();
});
afterEach(async () => {
  await settled();
  restoreBrowser();
});

describe("a list per window", () => {
  test("reading counts only in the list of the window", async () => {
    const second = await openTab(2);
    expect((await world.state(second)).workId).toBe("hers");
    await readNext(second);
    expect(await readThrough()).toEqual([7, 8]);

    const first = await openTab(1);
    expect((await world.state(first)).workId).toBe("mine");
    await readNext(first);
    expect(await readThrough()).toEqual([8, 8]);
  });

  test("a new window shows the default list, and so does one that was closed", async () => {
    const third = await openTab(3);
    expect(await world.fromFrame(third, "list.current", {})).toBe("main");
    world.events.windowRemoved.emit(2);
    await settled();
    expect((await windowListsItem.getValue()).windows).toEqual({});
  });

  test("choosing a list reads the open pages again, in this window only", async () => {
    const [second, first] = [await openTab(2), await openTab(1)];
    await world.fromFrame(second, "list.choose", { listId: "main" });
    expect((await world.state(second)).workId).toBe("mine");
    await world.fromFrame(second, "list.choose", { listId: evening });
    expect((await world.state(second)).workId).toBe("hers");
    expect((await world.state(first)).workId).toBe("mine");
    expect([world.badges.get(second), world.badges.get(first)]).toEqual(["•", undefined]);
  });

  test("the last seconds read are saved in the list left", async () => {
    const tabId = await openTab(2);
    await world.fromPage(tabId, "page.progress", progress);
    await world.fromPage(tabId, "page.progress", { ...progress, page: 6 });
    await world.fromFrame(tabId, "list.choose", { listId: "main" });
    expect((await eveningLibrary()).works["hers"]?.position?.page).toBe(6);
    expect((await libraryItem.getValue()).works["mine"]?.position).toBeNull();
  });

  test("the last seconds read are saved when the tab is closed", async () => {
    const tabId = await openTab(2);
    await world.fromPage(tabId, "page.progress", progress);
    await world.fromPage(tabId, "page.progress", { ...progress, page: 6 });
    world.tabs.delete(tabId);
    world.events.tabRemoved.emit(tabId);
    await settled();
    expect((await eveningLibrary()).works["hers"]?.position?.page).toBe(6);
  });

  test("a tab dragged to another window follows its list", async () => {
    const tabId = await openTab(2);
    world.events.detached.emit(tabId, { oldWindowId: 2 });
    world.get(tabId).windowId = 1;
    world.events.attached.emit(tabId, { newWindowId: 1 });
    await settled();
    expect((await world.state(tabId)).workId).toBe("mine");
  });

  test("even when the background was stopped while it was dragged", async () => {
    const tabId = await openTab(2);
    world.get(tabId).windowId = 1;
    world.events.attached.emit(tabId, { newWindowId: 1 });
    await settled();
    expect((await world.state(tabId)).workId).toBe("mine");
  });

  test("a change names its list, whatever the window shows since", async () => {
    const tabId = await openTab(1);
    const command = { type: "editWork", id: "hers", patch: { note: "Typed before" } };
    await world.fromFrame(tabId, "library.run", { ...command, listId: evening });
    expect((await eveningLibrary()).works["hers"]?.note).toBe("Typed before");
    await expect(
      world.fromFrame(tabId, "library.run", { ...command, listId: "unknown" }),
    ).rejects.toThrow("not open");
  });

  test("a site followed by one list is unknown in the other", async () => {
    await libraryItem.setValue(EMPTY_LIBRARY);
    const [first, second] = [await openTab(1), await openTab(2)];
    expect((await world.state(first)).siteId).toBeNull();
    expect((await world.state(second)).siteId).toBe("site");
    await world.fromFrame(first, "site.granted", { origin: "https://a.test", granted: true });
    await settled();
    expect((await libraryItem.getValue()).sites).toHaveLength(1);
    expect((await world.state(first)).toast?.kind).toBe("newWork");
  });

  test("a content script can only ask which list it is in", async () => {
    const tabId = await openTab(2);
    expect(await world.fromPage(tabId, "page.list")).toBe(evening);
    const move = { from: evening, to: "main", workIds: ["hers"] };
    await expect(world.fromPage(tabId, "list.move", move)).rejects.toThrow("refused");
    await expect(world.fromPage(tabId, "list.remove", { listId: evening })).rejects.toThrow(
      "refused",
    );
  });
});

describe("a protected list", () => {
  const protect = (tabId: number, change: object) =>
    world.fromFrame(tabId, "list.protect", { listId: evening, ...change });
  const choose = (tabId: number, listId: string, password?: string) =>
    world.fromFrame(tabId, "list.choose", { listId, ...(password ? { password } : {}) });

  test("is asked its password in each window, until it is locked", async () => {
    const [first, second] = [await openTab(1), await openTab(2)];
    expect(await protect(second, { password: "moon" })).toBe(true);
    // Open where it was, and closed elsewhere.
    expect((await world.state(second)).workId).toBe("hers");
    expect(await choose(first, evening)).toBe(false);
    expect(await choose(first, evening, "sun")).toBe(false);
    expect((await world.state(first)).workId).toBe("mine");
    expect(await choose(first, evening, "moon")).toBe(true);
    expect((await world.state(first)).workId).toBe("hers");

    await choose(first, "main");
    expect((await world.state(first)).workId).toBe("mine");
    expect(await choose(first, evening)).toBe(false);
  });

  test("leaves nothing in the tabs of a window once locked", async () => {
    const tabId = await openTab(2);
    await protect(tabId, { password: "moon" });
    await world.fromFrame(tabId, "nav.openWork", { workId: "hers", newTab: false });
    await choose(tabId, "main");
    const state = await world.state(tabId);
    expect(state.back).toBeNull();
    expect(JSON.stringify(state)).not.toContain("hers");
  });

  test("a window that is closed locks it", async () => {
    const tabId = await openTab(2);
    await protect(tabId, { password: "moon" });
    world.events.windowRemoved.emit(2);
    await settled();
    expect(await world.fromFrame(tabId, "list.current", {})).toBe("main");
    expect(await choose(tabId, evening)).toBe(false);
  });

  test("its password is changed with the current one, or replaced when forgotten", async () => {
    const tabId = await openTab(1);
    await protect(tabId, { password: "moon" });
    expect(await protect(tabId, { password: null })).toBe(false);
    expect(await protect(tabId, { password: "sun", current: "star" })).toBe(false);
    expect(await protect(tabId, { password: "sun", current: "moon" })).toBe(true);
    expect(await choose(tabId, evening, "moon")).toBe(false);
    expect(await protect(tabId, { password: "star", forgotten: true })).toBe(true);
    expect(await choose(tabId, evening, "star")).toBe(true);
    expect((await eveningLibrary()).works["hers"]).toBeDefined();
    expect(await protect(tabId, { password: null, current: "star" })).toBe(true);
    expect((await listsItem.getValue())[1]).toEqual({ id: evening, name: "Soirée" });
  });

  test("receives works only with its password; its name can change", async () => {
    const tabId = await openTab(1);
    await protect(tabId, { password: "moon" });
    const move = { from: "main", to: evening, workIds: ["mine"] };
    expect(await world.fromFrame(tabId, "list.move", move)).toEqual({ undo: null, refused: true });
    expect((await libraryItem.getValue()).works["mine"]).toBeDefined();
    await world.fromFrame(tabId, "list.move", { ...move, password: "moon" });
    expect((await libraryItem.getValue()).works).toEqual({});
    await world.fromFrame(tabId, "list.rename", { listId: evening, name: "Nuit" });
    expect(await choose(tabId, evening)).toBe(false);
  });

  test("can be created protected; the default list never is", async () => {
    const tabId = await openTab(1);
    const made = await world.fromFrame(tabId, "list.create", { name: "Secret", password: "moon" });
    const { listId } = made as { listId: string };
    expect(await choose(tabId, listId)).toBe(false);
    expect(JSON.stringify(await listsItem.getValue())).not.toContain("moon");
    const change = { listId: "main", password: "moon" };
    await expect(world.fromFrame(tabId, "list.protect", change)).rejects.toThrow("default");
    await expect(
      world.fromPage(tabId, "list.choose", { listId: evening, password: "moon" }),
    ).rejects.toThrow("refused");
  });
});

describe("managing the lists", () => {
  test("names are unique, and the default list can only be renamed", async () => {
    const tabId = await openTab(1);
    await expect(world.fromFrame(tabId, "list.create", { name: "SOIRÉE" })).rejects.toThrow("name");
    await world.fromFrame(tabId, "list.rename", { listId: "main", name: "Manga" });
    expect((await listsItem.getValue())[0]).toEqual({ id: "main", name: "Manga" });
    await expect(world.fromFrame(tabId, "list.remove", { listId: "main" })).rejects.toThrow(
      "default",
    );
  });

  test("a removed list leaves nothing, and its windows go back to the default one", async () => {
    const tabId = await openTab(2);
    await world.fromFrame(tabId, "list.remove", { listId: evening });
    expect(await listsItem.getValue()).toHaveLength(1);
    expect(await libraryItemOf(evening).raw.getValue()).toEqual(EMPTY_LIBRARY);
    expect((await world.state(tabId)).workId).toBe("mine");
    expect(world.badges.get(tabId)).toBe("");
  });

  test("works move with their site, and the move can be undone from anywhere", async () => {
    const site = makeSite({ id: "b", name: "b.test", origins: ["https://b.test"] });
    const night = makeWork({ id: "night", sources: [makeSource({ siteId: "b" })], rating: 4 });
    const before = libraryOf([makeWork({ id: "mine" }), night], { sites: [makeSite(), site] });
    await libraryItem.setValue(before);
    const other = await eveningLibrary();
    const tabId = await openTab(1);
    const learned = await libraryItem.getValue();
    const move = { from: "main", to: evening, workIds: ["night"] };
    const { undo } = (await world.fromFrame(tabId, "list.move", move)) as { undo: string };
    expect(Object.keys((await libraryItem.getValue()).works)).toEqual(["mine"]);
    expect((await libraryItem.getValue()).sites).toHaveLength(1);
    expect((await eveningLibrary()).works["night"]?.rating).toBe(4);
    expect((await eveningLibrary()).sites).toHaveLength(2);

    expect(await world.fromFrame(tabId, "library.undo", { undo })).toBe(true);
    expect(await libraryItem.getValue()).toEqual(learned);
    expect(await eveningLibrary()).toEqual(other);
  });

  test("a damaged index is never replaced", async () => {
    await listsItem.raw.setValue("broken");
    const tabId = world.addTab("https://a.test/", { windowId: 1 });
    await expect(world.fromFrame(tabId, "list.create", { name: "New" })).rejects.toThrow(
      "not valid",
    );
    expect(await listsItem.raw.getValue()).toBe("broken");
  });
});
