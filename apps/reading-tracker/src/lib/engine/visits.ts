import { undoOf } from "../commands";
import type { Library, PageAnalysis, Site } from "../model";
import { isUpToDate } from "../progress";
import { settings } from "../storage";
import { EMPTY_TAB, type TabState, type Toast } from "../tab-state";
import { learnWork } from "./learning";
import { decidePage, type PageDecision, type PageOptions } from "./pages";
import { isQuestion, type PageContext } from "./questions";
import { followedSite, openTabsOf } from "./sites";
import { type Transaction, transact } from "./store";
import { inject, pushView, readPage } from "./view";

/** Pages seen in the tabs: runs the decisions of pages.ts. */

export async function contextOf(
  transaction: Transaction,
  tabId: number,
  origin: string | undefined,
): Promise<PageContext> {
  const library = await transaction.library();
  return {
    library,
    settings: await settings.getValue(),
    site: origin ? await followedSite(library, origin) : null,
    tab: await transaction.tab(tabId),
    memory: await transaction.memory(tabId),
    now: transaction.now,
  };
}

/**
 * What to say when the last change ended the work, or read its last published chapter. Undoing
 * "finished" keeps the chapters read.
 */
export async function endToast(
  transaction: Transaction,
  workId: string,
  before: Library,
  after: Library,
): Promise<Toast | null> {
  const old = before.works[workId];
  const work = after.works[workId];
  if (!old || !work) {
    return null;
  }
  const { askRating } = await settings.getValue();
  if (work.state !== "done") {
    const caughtUp = work.readThrough > old.readThrough && isUpToDate(work) && !isUpToDate(old);
    if (!caughtUp || !askRating || work.rating !== null || work.ratingAsked) {
      return null;
    }
    await transaction.run([{ type: "askedRating", id: workId }]);
    return { kind: "caughtUp", workId };
  }
  if (old.state === "done") {
    return null;
  }
  const state = old.state === "paused" ? "paused" : "reading";
  const undo = await transaction.saveUndo({ works: { [workId]: { ...work, state } }, rest: {} });
  return { kind: "finished", workId, undo, rate: askRating };
}

const chapterTimers = new Map<number, { url: string; timer: ReturnType<typeof setTimeout> }>();
let onChapterOpen: (tabId: number, url: string) => void = () => {};

/** Called a few seconds after a chapter was opened. */
export function setChapterListener(listener: typeof onChapterOpen): void {
  onChapterOpen = listener;
}

const CHAPTER_DELAY = 10_000;

export function stopChapterTimer(tabId: number): void {
  clearTimeout(chapterTimers.get(tabId)?.timer);
  chapterTimers.delete(tabId);
}

/**
 * Site that only counts chapters: one that stays open for a while is read. The background is
 * never stopped so soon after an event, and a lost timer only delays the count to the next page.
 */
export function watchChapter(tabId: number, tab: TabState, site: Site | null): void {
  if (site?.measure !== "chapter" || tab.workId === null || tab.chapter === null) {
    stopChapterTimer(tabId);
    return;
  }
  const { url } = tab;
  if (chapterTimers.get(tabId)?.url === url) {
    return;
  }
  stopChapterTimer(tabId);
  const timer = setTimeout(() => {
    chapterTimers.delete(tabId);
    onChapterOpen(tabId, url);
  }, CHAPTER_DELAY);
  chapterTimers.set(tabId, { url, timer });
}

export type PageAnswer = Pick<PageDecision, "scrollTo" | "follow">;

export async function seePage(
  tabId: number,
  analysis: PageAnalysis,
  options: PageOptions = {},
): Promise<PageAnswer> {
  const answer = await transact(tabId, async (transaction) => {
    const { analysis: last } = await transaction.tab(tabId);
    if (last?.key !== analysis.key || last.chapter !== analysis.chapter) {
      await transaction.askJumpsAgain(tabId);
    }
    const context = await contextOf(transaction, tabId, analysis.origin);
    const { commands, tab, scrollTo, follow } = decidePage(context, analysis, options);
    const { before, after } = await transaction.run(commands);
    let { toast } = tab;
    if (toast?.kind === "autoLinked" && toast.undo === null) {
      toast = { ...toast, undo: await transaction.saveUndo(undoOf(before, after)) };
    } else if (tab.workId && !isQuestion(toast)) {
      toast = (await endToast(transaction, tab.workId, before, after)) ?? toast;
    }
    // Nothing is remembered about the pages of the sites that are not followed.
    if (context.site || context.tab !== EMPTY_TAB) {
      await transaction.setTab(tabId, { ...tab, toast });
    }
    watchChapter(tabId, tab, context.site);
    return { scrollTo, follow };
  });
  void learnWork(tabId);
  return answer;
}

const stateOf = (tabId: number) => transact(tabId, (transaction) => transaction.tab(tabId));

/** Reads the page again. false when it cannot be read. */
export async function refreshPage(tabId: number, options: PageOptions = {}): Promise<boolean> {
  const analysis = await readPage(tabId, await stateOf(tabId));
  if (analysis) {
    await seePage(tabId, analysis, options);
  }
  return analysis !== null;
}

/**
 * Open tabs of sites just followed or changed, in the windows that show the list. A new content
 * script announces its page itself.
 */
export async function refreshTabs(listId: string, sites: readonly Site[]): Promise<void> {
  const open = await openTabsOf(sites);
  const lists = await Promise.all(
    open.map((tabId) => transact(tabId, (transaction) => transaction.listOf(tabId))),
  );
  const tabIds = open.filter((_, index) => lists[index] === listId);
  await Promise.all(
    tabIds.map(async (tabId) => {
      const alive = await pushView(tabId, await stateOf(tabId));
      await (alive ? refreshPage(tabId) : inject(tabId));
    }),
  );
}

const lastSeen = new Map<number, number>();
let clock = 0;

/** A content script spoke: the page of the tab can be read. */
export function noteAlive(tabId: number): void {
  clock += 1;
  lastSeen.set(tabId, clock);
}

/**
 * A page finished loading. Without content script (site not followed), what was known about the
 * previous page is forgotten; the way back and the panel are kept.
 */
export async function onPageLoaded(tabId: number): Promise<void> {
  const started = lastSeen.get(tabId);
  const state = await stateOf(tabId);
  if (state === EMPTY_TAB || (await pushView(tabId, state))) {
    return;
  }
  stopChapterTimer(tabId);
  await transact(tabId, async (transaction) => {
    if (lastSeen.get(tabId) === started) {
      const { back, panelOpen } = await transaction.tab(tabId);
      await transaction.setTab(tabId, { ...EMPTY_TAB, back, panelOpen });
    }
  });
}

export async function onTabRemoved(tabId: number): Promise<void> {
  stopChapterTimer(tabId);
  lastSeen.delete(tabId);
  await transact(tabId, (transaction) => transaction.removeTab(tabId));
}

/** A permission was removed in the browser: its tabs are not followed any more. */
export function forgetRefusedSites(): Promise<void> {
  return transact(null, async (transaction) => {
    for (const [key, tab] of Object.entries(await transaction.tabs())) {
      const origin = tab.analysis?.origin;
      const listId = await transaction.listOf(Number(key));
      if (tab.siteId === null || !origin || listId === null) {
        continue;
      }
      if (!(await followedSite(await transaction.library(listId), origin))) {
        const { back, panelOpen } = tab;
        await transaction.setTab(Number(key), { ...EMPTY_TAB, back, panelOpen });
      }
    }
  });
}
