import { type Work, webUrl } from "../model";
import { openPosition, type ResumeTarget, resumeTarget, toWorkNumber } from "../progress";
import type { TabState } from "../tab-state";

export interface OpenRequest {
  /** Work's number. Omitted: resume. */
  chapter?: number | undefined;
  siteId?: string | undefined;
  fromStart?: boolean | undefined;
}

export interface OpenTarget {
  url: string;
  opening: NonNullable<TabState["opening"]>;
}

function chapterTarget(work: Work, chapter: number, siteId?: string): ResumeTarget | null {
  const position = openPosition(work);
  const here = position?.chapter === chapter && (!siteId || position.siteId === siteId);
  if (here) {
    return { url: position.url, siteId: position.siteId, kind: "position", chapter };
  }
  const sources = work.sources
    .filter((source) => !siteId || source.siteId === siteId)
    .toSorted((a, b) => (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0));
  for (const source of sources) {
    const known = source.chapters.find((item) => toWorkNumber(source, item.n) === chapter);
    if (known) {
      return { url: known.url, siteId: source.siteId, kind: "next", chapter };
    }
  }
  return null;
}

/** Address to open for a work, and what to do when its page is loaded. null when unknown. */
export function openTarget(work: Work, request: OpenRequest): OpenTarget | null {
  const target =
    request.chapter === undefined
      ? resumeTarget(work, request.siteId)
      : chapterTarget(work, request.chapter, request.siteId);
  if (!target || !webUrl.safeParse(target.url).success) {
    return null;
  }
  const { kind, url } = target;
  const opening = { workId: work.id, kind, page: null, ratio: null };
  const position = openPosition(work);
  if (kind !== "position" || !position) {
    return { url, opening };
  }
  const { page, pages, ratio } = position;
  return {
    url,
    opening: request.fromStart
      ? { ...opening, page: 0, ratio: 0 }
      : { ...opening, page: pages > 0 ? page : null, ratio },
  };
}
