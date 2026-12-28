import type { Library, PageAnalysis, Source, Work } from "@/lib/model";
import { preferredSource, toSiteNumber } from "@/lib/progress";
import { asksRating, type TabState, type Toast } from "@/lib/tab-state";

/** What the toasts say, computed from the tab and the library. */

/** "https://www.a.test/w" -> "a.test"; empty when it is not an address. */
export function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Host of the page under the toast. */
export const pageHost = (state: Pick<TabState, "url" | "analysis">): string =>
  hostOf(state.analysis?.origin ?? state.url);

/** Last whole chapter before `chapter`: what "mark the previous ones as read" covers. */
export const chaptersBefore = (chapter: number | null): number =>
  chapter === null ? 0 : Math.max(0, Math.ceil(chapter) - 1);

export const siteName = (library: Library, source: Pick<Source, "siteId" | "url">): string =>
  library.sites.find((site) => site.id === source.siteId)?.name ?? hostOf(source.url);

/** Site on which the work was read before this page. */
export function otherSource(work: Work, siteId: string | null): Source | undefined {
  return preferredSource(work, (source) => source.siteId !== siteId);
}

/** Number to suggest on this site for a chapter of the work. */
export function siteNumber(work: Work, siteId: string | null, chapter: number): number {
  const source = work.sources.find((item) => item.siteId === siteId);
  return source ? toSiteNumber(source, chapter) : chapter;
}

const ID_NAMES: Record<string, string> = {
  anilist: "AniList",
  mal: "MyAnimeList",
  myanimelist: "MyAnimeList",
  mangaupdates: "MangaUpdates",
  kitsu: "Kitsu",
  isbn: "ISBN",
};

/** "AniList": the identifier shared by the page and the work. */
export function sharedIdName(work: Work, analysis: PageAnalysis | null): string | null {
  const name = Object.entries(analysis?.externalIds ?? {}).find(
    ([key, value]) => work.externalIds[key] === value,
  )?.[0];
  return name === undefined ? null : (ID_NAMES[name.toLowerCase()] ?? name);
}

const INFORMATION: ReadonlySet<Toast["kind"]> = new Set([
  "siteDenied",
  "siteAdded",
  "added",
  "ignored",
  "autoLinked",
  "linked",
  "finished",
  "resumed",
  "nextByButton",
  "removed",
]);

/** Messages close by themselves; questions wait for an answer. */
export const isInformation = (toast: Toast): boolean =>
  INFORMATION.has(toast.kind) && !asksRating(toast);
