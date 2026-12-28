import { browser } from "wxt/browser";
import { groupOf } from "../progress";
import { EMPTY_TAB, type TabState } from "../tab-state";
import { log } from "./log";
import { type OpenRequest, openTarget } from "./open-target";
import { currentUrl, isWebUrl } from "./origins";
import { transact } from "./store";

/** Links of the extension: they replace the current page, and offer a way back. */

export interface OpenWorkRequest extends OpenRequest {
  workId: string;
  newTab: boolean;
  /** Shows the new tab at once, which otherwise opens behind. */
  front?: boolean | undefined;
}

/** The page being left. Its address is hidden by the browser on the sites not allowed. */
async function pageLeft(tabId: number, state: TabState): Promise<TabState["back"]> {
  const tab = await browser.tabs.get(tabId).catch(() => undefined);
  const url = tab?.url ?? state.analysis?.url;
  if (!isWebUrl(url)) {
    return null;
  }
  return { url, title: (tab?.title || state.analysis?.title || url).slice(0, 500) };
}

export async function openIn(tabId: number | null, request: OpenWorkRequest): Promise<boolean> {
  const url = await transact(tabId, async (transaction) => {
    const { works, sites } = await transaction.library();
    const work = works[request.workId];
    const found = work && openTarget(work, request);
    if (!found) {
      return null;
    }
    const target = { ...found, url: currentUrl(found.url, sites) };
    if (request.newTab || tabId === null) {
      // Inside the transaction: the new page is only handled once `opening` is stored.
      const created = await browser.tabs.create({
        url: target.url,
        active: request.front ?? !request.newTab,
        ...(tabId === null ? {} : { openerTabId: tabId }),
      });
      if (created.id !== undefined) {
        await transaction.setTab(created.id, { ...EMPTY_TAB, opening: target.opening });
      }
      return "";
    }
    const state = await transaction.tab(tabId);
    const back = await pageLeft(tabId, state);
    await transaction.setTab(tabId, {
      ...state,
      toast: null,
      opening: target.opening,
      back: back?.url === target.url ? state.back : back,
    });
    return target.url;
  });
  if (url && tabId !== null) {
    await browser.tabs.update(tabId, { url });
  }
  return url !== null;
}

/** The user stays on the page opened: the one left is forgotten. */
export function stay(tabId: number): Promise<void> {
  return transact(tabId, async (transaction) => {
    await transaction.setTab(tabId, { ...(await transaction.tab(tabId)), back: null });
  });
}

export async function goBack(tabId: number): Promise<void> {
  const back = await transact(tabId, async (transaction) => {
    const state = await transaction.tab(tabId);
    if (state.back) {
      await transaction.setTab(tabId, { ...state, back: null, opening: null, toast: null });
    }
    return state.back;
  });
  if (back) {
    await browser.tabs.update(tabId, { url: back.url });
  }
}

/** The options page already open: Chrome lists the extension's pages, Firefox shows their address. */
async function findOptionsTab(page: string, windowId?: number): Promise<number | undefined> {
  try {
    if (typeof browser.runtime.getContexts === "function") {
      const contexts = await browser.runtime.getContexts({ contextTypes: ["TAB"] });
      return contexts.find(
        (item) =>
          item.documentUrl?.startsWith(page) &&
          (windowId === undefined || item.windowId === windowId),
      )?.tabId;
    }
    return (await browser.tabs.query(windowId === undefined ? {} : { windowId })).find((tab) =>
      tab.url?.startsWith(page),
    )?.id;
  } catch (error) {
    log.debug("options page not searched", error);
    return undefined;
  }
}

/** Window of the tab, when it matters: with several lists, each window shows its own. */
async function windowToUse(tabId: number | null): Promise<number | undefined> {
  const lists = await transact(tabId, (transaction) => transaction.lists());
  return tabId === null || lists.length === 1
    ? undefined
    : (await browser.tabs.get(tabId)).windowId;
}

/** `from`: tab where the user asks for it. */
export async function openOptions(
  section: "library" | "settings" | "tags",
  from: number | null,
): Promise<void> {
  const page = browser.runtime.getURL("/options.html");
  const url = `${page}#${section}`;
  const windowId = await windowToUse(from);
  const tabId = await findOptionsTab(page, windowId);
  if (tabId === undefined) {
    await browser.tabs.create({ url, ...(windowId === undefined ? {} : { windowId }) });
    return;
  }
  const tab = await browser.tabs.update(tabId, { active: true, url });
  if (tab?.windowId !== undefined) {
    await browser.windows.update(tab.windowId, { focused: true });
  }
}

/** Keyboard shortcut: the most recently read work, in the current tab. */
export async function resumeLast(given: number | undefined): Promise<void> {
  const tabId = given ?? (await activeTab());
  const library = await transact(tabId, (transaction) => transaction.library());
  const works = Object.values(library.works)
    .filter((work) => work.lastReadAt !== null && groupOf(work) !== "done")
    .toSorted((a, b) => (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0));
  const work = works.find((item) => openTarget(item, {}) !== null);
  if (work) {
    await openIn(tabId, { workId: work.id, newTab: false });
  }
}

export async function activeTab(): Promise<number | null> {
  const [tab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
  return tab?.id ?? null;
}
