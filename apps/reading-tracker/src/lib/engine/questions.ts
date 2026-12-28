import { findMatches, type Match, matchesForType } from "../match";
import type { Library, PageAnalysis, Site, Work } from "../model";
import { currentRead, isElsewhere, maxRead } from "../progress";
import type { Settings } from "../storage";
import { asksRating, type TabState, type Toast, type ToastKind } from "../tab-state";
import { titleKey } from "../text";
import { hasOtherType } from "../versions";
import { typeOfSite } from "../work-types";
import { keyOf } from "./facts";

/** Which toast a page deserves. Pure functions. */

/** "It is another work": pair never compared again. */
export interface Separated {
  workId: string;
  siteId: string;
  key: string;
}

/** What was already answered. Tokens are built by `offerToken`, `jumpToken`, `chapterToken`. */
export interface Memory {
  dismissed: readonly string[];
  /** Sites whose missing reading area was already reported in this browser session. */
  noZone: readonly string[];
  separated: readonly Separated[];
}

export interface PageContext {
  library: Library;
  settings: Pick<Settings, "offer">;
  /** null: the origin is not followed (unknown, disabled or not allowed by the browser). */
  site: Site | null;
  tab: TabState;
  memory: Memory;
  now: number;
}

export const SITE_TOASTS: readonly ToastKind[] = ["askSite", "siteDenied", "siteMoved"];
export const OFFERS: readonly ToastKind[] = [
  "newWork",
  "unknownTitle",
  "sameWork",
  "severalWorks",
  "numbering",
];
/** Messages (often with "undo") that stay displayed when the page changes. */
export const CARRIED: readonly ToastKind[] = [
  "added",
  "ignored",
  "autoLinked",
  "linked",
  "finished",
  "caughtUp",
  "removed",
];
const INFOS: readonly ToastKind[] = [...CARRIED, "siteAdded", "resumed", "nextByButton"];

export const isQuestion = (toast: Toast | null): boolean =>
  toast !== null && !INFOS.includes(toast.kind);

export const offerToken = (siteId: string, key: string) => `offer:${siteId} ${key}`;
export const jumpToken = (workId: string, chapter: number) => `jump:${workId} ${chapter}`;
export const isJumpToken = (token: string) => token.startsWith("jump:");
export const chapterToken = (url: string) => `chapter:${url}`;

/** Pages read before offering an unknown work; part of the text for a novel. */
const OFFER_PAGES = 3;
const OFFER_RATIO = 0.2;

/** The site probably cuts the work into other chapters: its numbers cannot be compared. */
export function isCutDifferently(
  work: Work,
  page: Pick<PageAnalysis, "chapter" | "total">,
): boolean {
  const read = maxRead(work);
  if (read === 0) {
    return false;
  }
  if (work.total && page.total) {
    return Math.abs(work.total - page.total) / Math.max(work.total, page.total) > 0.3;
  }
  const next = Math.floor(read) + 1;
  return page.chapter !== null && Math.abs(page.chapter - next) > Math.max(10, next / 2);
}

/** "This is not the next chapter" is not answered yet: nothing is counted meanwhile. */
export function isJumpPending(
  work: Work,
  tab: Pick<TabState, "chapter" | "peek">,
  memory: Pick<Memory, "dismissed">,
): boolean {
  const { chapter, peek } = tab;
  return (
    chapter !== null &&
    !peek &&
    isElsewhere(work, chapter) &&
    !memory.dismissed.includes(jumpToken(work.id, chapter))
  );
}

/** What must be asked about a page whose work is followed. */
export function readingQuestion(
  work: Work,
  site: Site,
  tab: TabState,
  memory: Memory,
): Toast | null {
  const { analysis, chapter } = tab;
  if (analysis?.kind !== "chapter" || analysis.missing) {
    return null;
  }
  if (chapter === null) {
    const asked = tab.peek || memory.dismissed.includes(chapterToken(analysis.url));
    return asked ? null : { kind: "unknownChapter", workId: work.id };
  }
  if (isJumpPending(work, tab, memory)) {
    return { kind: "jump", workId: work.id, lastRead: currentRead(work), chapter };
  }
  if (site.measure === "pages" && !analysis.hasZone && !memory.noZone.includes(site.id)) {
    return { kind: "noZone", siteId: site.id };
  }
  return null;
}

export function isIgnored(
  library: Library,
  siteId: string,
  key: string,
  page: Pick<PageAnalysis, "title" | "altTitles" | "externalIds">,
): boolean {
  const { externalIds } = page;
  const titles = [page.title ?? "", ...page.altTitles].map(titleKey).filter(Boolean);
  return library.ignored.some(
    (item) =>
      (item.siteId === siteId && item.key === key) ||
      titles.includes(titleKey(item.title)) ||
      Object.entries(externalIds).some(([name, value]) => item.externalIds[name] === value),
  );
}

export const unknownWork = (analysis: PageAnalysis): Toast => ({
  kind: analysis.title?.trim() ? "newWork" : "unknownTitle",
});

/** Toast about an unknown work, or the work to link at once. */
export function offer(
  { library, settings, memory }: PageContext,
  analysis: PageAnalysis,
  siteId: string,
  key: string,
  ready: boolean,
): { link: Work } | { toast: Toast | null } {
  if (isIgnored(library, siteId, key, analysis)) {
    return { toast: null };
  }
  const compared = findMatches(library, analysis).filter(
    ({ work }) =>
      !memory.separated.some(
        (item) => item.workId === work.id && item.siteId === siteId && item.key === key,
      ),
  );
  const typeId = typeOfSite(library, siteId);
  const matches = matchesForType(library, compared, typeId);
  const dismissed = memory.dismissed.includes(offerToken(siteId, key));
  const sure = matches.filter(
    ({ reason, work }) => reason === "externalId" && !hasOtherType(library, work, typeId),
  );
  const [first] = sure.length === 1 ? sure : matches;
  if (first && sure.length === 1 && !isCutDifferently(first.work, analysis)) {
    return { link: first.work };
  }
  if (dismissed) {
    return { toast: null };
  }
  if (!first) {
    return { toast: ready && settings.offer !== "never" ? unknownWork(analysis) : null };
  }
  if (sure.length === 1) {
    return { toast: { kind: "numbering", workId: first.work.id } };
  }
  return { toast: questionAbout(matches, analysis) };
}

function questionAbout(matches: readonly Match[], analysis: PageAnalysis): Toast {
  const [first, second] = matches;
  if (!first) {
    return unknownWork(analysis);
  }
  return second
    ? { kind: "severalWorks", workIds: matches.map((match) => match.work.id) }
    : { kind: "sameWork", workId: first.work.id, reason: first.reason };
}

/** What to ask when the user wants to follow the work of the page. */
export function followQuestion(
  library: Library,
  analysis: PageAnalysis,
  siteId: string | null,
): Toast {
  const matches = findMatches(library, analysis);
  return questionAbout(matchesForType(library, matches, typeOfSite(library, siteId)), analysis);
}

export const isEnough = (page: number, pages: number, ratio: number) =>
  page >= OFFER_PAGES || (pages === 0 && ratio >= OFFER_RATIO);

export const isReady = ({ settings, tab }: Pick<PageContext, "settings" | "tab">): boolean =>
  settings.offer === "open" || (tab.seen?.count ?? 0) >= 2 || tab.page >= OFFER_PAGES;

/** What remains to be asked about the page when the displayed toast is closed. */
export function pageQuestion(context: PageContext): Toast | null {
  const { library, site, tab, memory } = context;
  if (!site || !tab.analysis || tab.analysis.missing) {
    return null;
  }
  const work = tab.workId === null ? undefined : library.works[tab.workId];
  if (work) {
    return readingQuestion(work, site, tab, memory);
  }
  const key = keyOf(tab.analysis);
  const found = key && offer(context, tab.analysis, site.id, key, isReady(context));
  return found && "toast" in found ? found.toast : null;
}

/** The toast of the same page is still true after a new analysis. */
export function isStillValid(toast: Toast, tab: TabState, tracked: Work | null, ignored: boolean) {
  const { analysis, chapter } = tab;
  if (OFFERS.includes(toast.kind)) {
    const titled = toast.kind === "unknownTitle" && Boolean(analysis?.title?.trim());
    return tracked === null && !ignored && analysis?.kind !== "other" && !titled;
  }
  switch (toast.kind) {
    case "askSite":
    case "siteDenied":
    case "siteMoved":
      return tab.siteId === null;
    case "siteAdded":
      return analysis?.kind === "other";
    case "unknownChapter":
      return tracked !== null && chapter === null;
    case "jump":
      return (
        tracked !== null && chapter === toast.chapter && !tab.peek && isElsewhere(tracked, chapter)
      );
    case "noZone":
      return analysis?.hasZone === false;
    case "missing":
      return analysis?.missing === true;
    case "finished":
    case "caughtUp":
      // It has no end of its own: another work being read closes it.
      return !asksRating(toast) || tracked === null || tracked.id === toast.workId;
    default:
      return true;
  }
}

const pathOf = (url: string) => new URL(url).pathname.replace(/\/$/, "");

/** Toast that asks to follow an unknown origin, or to link it to a site that moved. */
export function siteQuestion(
  library: Library,
  origin: string,
  analysis: PageAnalysis | null,
): Toast {
  const known = library.sites.some((site) => site.origins.includes(origin));
  const key = analysis?.key;
  if (known || !key) {
    return { kind: "askSite", origin };
  }
  // The whole path, not only the key: many sites use the same names of works.
  const path = pathOf(analysis.workUrl ?? analysis.url);
  const moved = library.sites.find((site) =>
    Object.values(library.works).some((work) =>
      work.sources.some(
        (source) => source.siteId === site.id && source.key === key && pathOf(source.url) === path,
      ),
    ),
  );
  return moved
    ? { kind: "siteMoved", origin, siteId: moved.id, siteName: moved.name }
    : { kind: "askSite", origin };
}
