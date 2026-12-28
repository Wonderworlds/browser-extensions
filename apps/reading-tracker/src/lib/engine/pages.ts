import { applyCommand, type Command } from "../commands";
import type { Library, PageAnalysis, Site, Work } from "../model";
import { currentRead, nextChapter, toWorkNumber } from "../progress";
import type { TabState, Toast } from "../tab-state";
import { findTracked, keyOf, learn, linkCommands } from "./facts";
import { hostOf } from "./origins";
import {
  CARRIED,
  isIgnored,
  isReady,
  isStillValid,
  offer,
  offerToken,
  type PageContext,
  readingQuestion,
  SITE_TOASTS,
} from "./questions";

/**
 * Decision about a page just seen: what it teaches, which question it raises. Pure function: the
 * caller runs the returned commands and stores the returned tab state.
 */

export type ScrollTarget = { page: number | null; ratio: number | null };

export interface PageDecision {
  commands: Command[];
  tab: TabState;
  scrollTo: ScrollTarget | null;
  /** The page must report its scrolling. */
  follow: boolean;
}

const isSameChapter = (a: PageAnalysis | null, b: PageAnalysis): boolean =>
  a !== null &&
  a.origin === b.origin &&
  a.key !== null &&
  a.key === b.key &&
  a.chapter !== null &&
  a.chapter === b.chapter;

/** State of the tab for a page just seen, before anything is known about its work. */
function pageState(tab: TabState, analysis: PageAnalysis, siteId: string | null): TabState {
  const same = tab.url === analysis.url && tab.analysis !== null;
  // The chapter given by the user is not forgotten when the page is analysed again.
  const givenChapter = same ? tab.givenChapter : null;
  const chapter =
    givenChapter ?? analysis.chapter ?? (same ? (tab.analysis?.chapter ?? null) : null);
  return {
    ...tab,
    url: analysis.url,
    analysis: { ...analysis, chapter, ...(givenChapter === null ? {} : { kind: "chapter" }) },
    givenChapter,
    siteId,
    workId: null,
    chapter: null,
    page: same ? tab.page : 0,
    pages: same ? tab.pages : analysis.pages,
    peek: tab.peek && (same || isSameChapter(tab.analysis, analysis)),
    picked: same ? tab.picked : null,
    picking: same ? tab.picking : null,
  };
}

/** Even without reading area: the user can show it later, and the page is not asked again. */
const reportsScrolling = ({ kind, missing }: PageAnalysis): boolean =>
  kind === "chapter" && !missing;

function decideUnfollowed(tab: TabState, analysis: PageAnalysis): PageDecision {
  const { toast } = tab;
  const asking = toast !== null && SITE_TOASTS.includes(toast.kind);
  const pending = asking && "origin" in toast && toast.origin === analysis.origin;
  const next = pageState(tab, analysis, null);
  return {
    commands: [],
    // Nothing is kept about a page that the user did not ask to read.
    tab: {
      ...next,
      analysis: pending || tab.panelOpen ? next.analysis : null,
      toast: pending ? toast : null,
      seen: null,
    },
    scrollTo: null,
    // Told only once: the site may be followed while this page is open.
    follow: reportsScrolling(analysis),
  };
}

const knowsUrl = (work: Work, url: string): boolean =>
  work.position?.url === url ||
  work.reread?.position?.url === url ||
  work.sources.some((source) => source.chapters.some((chapter) => chapter.url === url));

function decideMissing(context: PageContext, site: Site, next: TabState): TabState {
  const { library, tab } = context;
  const opened = tab.opening ? library.works[tab.opening.workId] : undefined;
  const work = opened ?? Object.values(library.works).find((item) => knowsUrl(item, next.url));
  if (!work) {
    return { ...next, toast: null };
  }
  const other = work.sources.find(
    (source) =>
      source.siteId !== site.id &&
      library.sites.some((item) => item.id === source.siteId && item.enabled),
  );
  return {
    ...next,
    workId: work.id,
    opening: null,
    toast: {
      kind: "missing",
      workId: work.id,
      host: hostOf(next.analysis?.origin ?? site.origins[0] ?? "https://unknown"),
      otherSiteId: other?.siteId ?? null,
    },
  };
}

/** The page was opened by a link of the extension: where to scroll, what to say. */
function decideOpening(
  work: Work,
  { opening, analysis }: TabState,
): { scrollTo: ScrollTarget | null; toast: Toast | null } {
  const nothing = { scrollTo: null, toast: null };
  if (opening?.workId !== work.id || analysis?.kind !== "chapter") {
    return nothing;
  }
  if (opening.kind === "last") {
    const toast: Toast = {
      kind: "nextByButton",
      workId: work.id,
      lastRead: currentRead(work),
      next: nextChapter(work),
    };
    return { scrollTo: null, toast };
  }
  const { page, ratio } = opening;
  if (opening.kind !== "position" || (page === null && ratio === null)) {
    return nothing;
  }
  const moved = Boolean(page) || Boolean(ratio);
  return {
    scrollTo: { page, ratio },
    toast: moved ? { kind: "resumed", workId: work.id, page } : null,
  };
}

const run = (library: Library, commands: readonly Command[], now: number): Library =>
  commands.reduce((next, command) => applyCommand(next, command, now), library);

export interface PageOptions {
  /** The user asks for it: offers the work at once, whatever the settings. */
  force?: boolean;
  /** The site was just added: says so when the page shows no work. */
  siteAdded?: boolean;
}

/** The page being decided, on a followed site. */
interface Visit {
  context: PageContext;
  site: Site;
  page: PageAnalysis;
  next: TabState;
  /** The page was already known: its toast stays while it is true. */
  same: boolean;
  /** Toast displayed before, that may stay. */
  kept: Toast | null;
}

type Decided = Omit<PageDecision, "follow">;
const only = (tab: TabState): Decided => ({ commands: [], tab, scrollTo: null });

const keptToast = ({ toast }: TabState, same: boolean): Toast | null =>
  toast && (same || CARRIED.includes(toast.kind)) ? toast : null;

function decideOther({ next, page, kept }: Visit, siteAdded: boolean): Decided {
  if (siteAdded) {
    return only({ ...next, toast: { kind: "siteAdded", host: hostOf(page.origin) } });
  }
  return only({ ...next, toast: kept && isStillValid(kept, next, null, false) ? kept : null });
}

/** The user asked: earlier refusals ("not now") and the settings do not count. */
const forced = (context: PageContext, siteId: string, key: string): PageContext => ({
  ...context,
  settings: { offer: "open" },
  memory: {
    ...context.memory,
    dismissed: context.memory.dismissed.filter((token) => token !== offerToken(siteId, key)),
  },
});

function decideUnknown(visit: Visit, key: string, force: boolean): Decided {
  const { site, page, same, kept } = visit;
  const context = force ? forced(visit.context, site.id, key) : visit.context;
  const { library, tab, settings } = context;
  const count = tab.seen?.key === key ? tab.seen.count + (same ? 0 : 1) : 1;
  const next = { ...visit.next, seen: { key, count } };
  const found = offer(context, page, site.id, key, isReady({ settings, tab: next }));
  if ("link" in found) {
    const { id } = found.link;
    const linked: Toast = { kind: "autoLinked", workId: id, undo: null };
    return decideTracked({ ...visit, next }, key, linkCommands(id, page, site.id, key), linked);
  }
  const ignored = isIgnored(library, site.id, key, page);
  const valid = kept && isStillValid(kept, next, null, ignored) ? kept : null;
  // Same page: the question already displayed (maybe further in its steps) stays.
  const toast = same && !force ? (valid ?? found.toast) : (found.toast ?? valid);
  return only({ ...next, toast, opening: null });
}

function decideTracked(
  { context, site, page, next, same, kept }: Visit,
  key: string,
  commands: Command[],
  linked: Toast | null = null,
): Decided {
  const tracked = findTracked(run(context.library, commands, context.now), site.id, key);
  if (!tracked) {
    return only(next);
  }
  const { work, source } = tracked;
  const chapter = page.kind === "chapter" ? page.chapter : null;
  const state: TabState = {
    ...next,
    workId: work.id,
    chapter: chapter === null ? null : toWorkNumber(source, chapter),
    seen: null,
  };
  const opened = decideOpening(work, state);
  const valid = kept && isStillValid(kept, state, work, false) ? kept : null;
  const question = readingQuestion(work, site, state, context.memory);
  const toast = same ? (valid ?? question) : (question ?? opened.toast ?? valid);
  return {
    commands,
    // A question that remains after the link is asked when its message is closed.
    tab: {
      ...state,
      // The page will be there soon, and only reports the scrolling of the user.
      page: opened.scrollTo?.page ?? state.page,
      toast: linked ?? toast,
      opening: null,
    },
    scrollTo: opened.scrollTo,
  };
}

function decideVisit(visit: Visit, { force = false, siteAdded = false }: PageOptions): Decided {
  const { context, site, page, next } = visit;
  if (page.missing) {
    return only(decideMissing(context, site, next));
  }
  const key = keyOf(page);
  if (key === null) {
    return decideOther(visit, siteAdded);
  }
  const tracked = findTracked(context.library, site.id, key);
  return tracked
    ? decideTracked(visit, key, [learn(tracked.work.id, tracked.source, page)])
    : decideUnknown(visit, key, force);
}

export function decidePage(
  context: PageContext,
  analysis: PageAnalysis,
  options: PageOptions = {},
): PageDecision {
  const { site, tab } = context;
  if (!site) {
    return decideUnfollowed(tab, analysis);
  }
  const next = pageState(tab, analysis, site.id);
  const page = next.analysis ?? analysis;
  const same = tab.url === analysis.url && tab.analysis !== null && tab.opening === null;
  const decided = decideVisit(
    { context, site, page, next, same, kept: keptToast(tab, same) },
    options,
  );
  // Even before the work is followed: the page is told only once.
  return { ...decided, follow: reportsScrolling(page) && site.measure === "pages" };
}
