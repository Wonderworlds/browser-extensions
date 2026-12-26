import type { Command } from "../commands";
import type { Work } from "../model";
import { isRead, isToRead, maxRead, openPosition, rereadOf } from "../progress";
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
  if (!found || !isToRead(found.work, found.chapter)) {
    return null;
  }
  const { work, chapter } = found;
  const about = { id: work.id, ...(context.tab.siteId ? { siteId: context.tab.siteId } : {}) };
  return isRead(work, chapter)
    ? { type: "reread", ...about, chapter, finished: true }
    : { type: "readChapters", ...about, chapters: [chapter] };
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
  // Looking at an old chapter must not move the place where the user stopped.
  const saved =
    !read && found && site.measure === "pages" && isToRead(found.work, found.chapter)
      ? found
      : null;
  const old = saved && openPosition(saved.work);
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

/** Beyond, chapters are not written one by one in the history. */
const MAX_MARKED = 500;

const chaptersBetween = (from: number, to: number): number[] => {
  const first = Math.floor(from) + 1;
  return Array.from({ length: Math.max(0, Math.ceil(to) - first) }, (_, index) => first + index);
};

/** Unread chapters skipped by opening this one (13 to 19); none while reading again. */
export const skippedChapters = (work: Work, chapter: number): number[] =>
  isRead(work, chapter) || rereadOf(work) ? [] : chaptersBetween(maxRead(work), chapter);

/** "Update": the reading goes on from this chapter. The furthest progress never moves back. */
export function continueFrom(work: Work, chapter: number): Command[] {
  const { id } = work;
  const before = Math.max(0, Math.ceil(chapter) - 1);
  if (isRead(work, chapter)) {
    return [{ type: "reread", id, chapter: before }];
  }
  const stop: Command = { type: "reread", id, chapter: null };
  const chapters = chaptersBetween(maxRead(work), chapter);
  if (chapters.length === 0) {
    return [stop];
  }
  return [
    stop,
    chapters.length > MAX_MARKED
      ? { type: "setReadThrough", id, chapter: before }
      : { type: "readChapters", id, chapters },
  ];
}
