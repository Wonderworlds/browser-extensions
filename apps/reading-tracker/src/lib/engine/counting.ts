import type { Command } from "../commands";
import { isRead } from "../progress";
import type { TabState, Toast } from "../tab-state";
import { keyOf } from "./facts";
import { isEnough, isJumpPending, offer, type PageContext } from "./questions";

/** What is recorded while a chapter is read. Pure functions. */

export interface PageProgress {
  url: string;
  page: number;
  pages: number;
  ratio: number;
  end: boolean;
}

export interface ProgressDecision {
  tab: TabState;
  /** Position to save: may wait a few seconds. */
  position: Command | null;
  /** Chapter finished: saved at once. */
  read: Command | null;
}

/** The work and chapter that this tab may count, null when nothing must be recorded. */
function countable(context: Pick<PageContext, "library" | "tab" | "memory">) {
  const { library, tab, memory } = context;
  const work = tab.workId === null ? undefined : library.works[tab.workId];
  if (!work || !tab.analysis || tab.analysis.missing || tab.chapter === null || tab.peek) {
    return null;
  }
  return isJumpPending(work, tab, memory) ? null : { work, chapter: tab.chapter };
}

/** The chapter of the tab is finished. null when it must not be counted. */
export function decideRead(
  context: Pick<PageContext, "library" | "tab" | "memory">,
  url: string,
): Command | null {
  const found = context.tab.url === url ? countable(context) : null;
  return found && !isRead(found.work, found.chapter)
    ? {
        type: "readChapters",
        id: found.work.id,
        chapters: [found.chapter],
        ...(context.tab.siteId ? { siteId: context.tab.siteId } : {}),
      }
    : null;
}

/** "Offer after a few pages": the unknown work was read long enough. */
function lateOffer(context: PageContext, { page, pages, ratio }: PageProgress): Toast | null {
  const { site, tab } = context;
  const key = tab.analysis && !tab.analysis.missing ? keyOf(tab.analysis) : null;
  if (!site || !tab.analysis || !key || tab.toast || !isEnough(page, pages, ratio)) {
    return tab.toast;
  }
  const found = offer(context, tab.analysis, site.id, key, true);
  return "toast" in found ? found.toast : null;
}

export function decideProgress(
  context: PageContext,
  progress: PageProgress,
): ProgressDecision | null {
  const { site, tab } = context;
  const { analysis } = tab;
  if (!site || !analysis || tab.url !== progress.url) {
    return null; // About a page already left.
  }
  const { page, pages, ratio, url } = progress;
  const next = { ...tab, page, pages };
  if (tab.workId === null) {
    return { tab: { ...next, toast: lateOffer(context, progress) }, position: null, read: null };
  }
  const read = progress.end ? decideRead(context, url) : null;
  const found = countable(context);
  // Reading an old chapter again must not move the place where the user stopped.
  const saved =
    !read && found && site.measure === "pages" && !isRead(found.work, found.chapter) ? found : null;
  const old = saved?.work.position;
  const moved =
    old?.chapter !== saved?.chapter ||
    old?.siteId !== site.id ||
    old?.page !== page ||
    Math.abs(old.ratio - ratio) > 0.01;
  const position: Command | null =
    saved && moved
      ? {
          type: "setPosition",
          id: saved.work.id,
          position: { chapter: saved.chapter, page, pages, ratio, url, siteId: site.id },
        }
      : null;
  return { tab: next, position, read };
}

/** "Mark 13 to 19 as read". */
export function chaptersBetween(from: number, to: number): number[] {
  const first = Math.floor(from) + 1;
  return Array.from({ length: Math.max(0, Math.ceil(to) - first) }, (_, index) => first + index);
}
