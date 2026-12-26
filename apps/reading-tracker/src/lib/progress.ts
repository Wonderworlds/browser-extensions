import type { Source, Work } from "./model";

/** Reading rules. Pure functions, in the work's own chapter numbers unless stated otherwise. */

export const toWorkNumber = (source: Pick<Source, "offset">, siteNumber: number): number =>
  Math.max(0, siteNumber - source.offset);

export const toSiteNumber = (source: Pick<Source, "offset">, workNumber: number): number =>
  workNumber + source.offset;

export function isRead(work: Pick<Work, "readThrough" | "extra">, chapter: number): boolean {
  return (chapter > 0 && chapter <= work.readThrough) || work.extra.includes(chapter);
}

/** Last chapter read, whatever the gaps before it; 0 when nothing is read. */
export function lastRead(work: Pick<Work, "readThrough" | "extra">): number {
  return Math.max(work.readThrough, ...work.extra);
}

/** Number of whole chapters read. */
export function countRead(work: Pick<Work, "readThrough" | "extra">): number {
  return Math.floor(work.readThrough) + work.extra.filter((n) => n >= 1 && n % 1 === 0).length;
}

/** First unread chapter. */
export function nextChapter(work: Pick<Work, "readThrough" | "extra">): number {
  return Math.floor(work.readThrough) + 1;
}

/** Chapters cut into parts (11.1, 11.2) count as the whole one; 10.5 is a bonus after 10. */
const wholeOf = (chapter: number): number => (chapter % 1 < 0.45 ? Math.floor(chapter) : chapter);

/** Moves the chapters that follow `readThrough` without a gap out of `extra`. */
function absorb(
  readThrough: number,
  extra: readonly number[],
): Pick<Work, "readThrough" | "extra"> {
  let through = readThrough;
  const rest: number[] = [];
  for (const n of [...new Set(extra)].sort((a, b) => a - b)) {
    if (n > 0 && wholeOf(n) <= Math.floor(through) + 1) {
      through = Math.max(through, n);
    } else if (n > through || n === 0) {
      rest.push(n);
    }
  }
  return { readThrough: through, extra: rest };
}

/** Marks one chapter as read. 10 -> 11 needs no gap filling, even if a 10.5 exists. */
export function markRead(
  work: Pick<Work, "readThrough" | "extra">,
  chapter: number,
): Pick<Work, "readThrough" | "extra"> {
  return absorb(work.readThrough, [...work.extra, chapter]);
}

/** Marks one chapter as not read; the ones after it stay read. */
export function markUnread(
  work: Pick<Work, "readThrough" | "extra">,
  chapter: number,
): Pick<Work, "readThrough" | "extra"> {
  const extra = work.extra.filter((n) => n !== chapter);
  if (chapter > work.readThrough || chapter === 0) {
    return { readThrough: work.readThrough, extra };
  }
  const through = Math.max(0, Math.ceil(chapter) - 1);
  for (let n = Math.floor(chapter) + 1; n <= work.readThrough; n += 1) {
    extra.push(n);
  }
  return { readThrough: through, extra: extra.sort((a, b) => a - b) };
}

/** Opening `chapter` skips unread ones (13 to 19 when 12 is read and 20 is opened). */
export function isJump(work: Pick<Work, "readThrough" | "extra">, chapter: number): boolean {
  return (
    lastRead(work) > 0 &&
    !isRead(work, chapter) &&
    wholeOf(chapter) > Math.floor(lastRead(work)) + 1
  );
}

/** All known chapters are read. */
export function isUpToDate(work: Pick<Work, "readThrough" | "extra" | "total">): boolean {
  return work.total !== null && work.total > 0 && work.readThrough >= work.total;
}

export const GROUPS = ["reading", "upToDate", "todo", "paused", "done"] as const;
export type Group = (typeof GROUPS)[number];

/** Where a work is displayed: "up to date" is deduced, never stored. */
export function groupOf(work: Work): Group {
  return work.state === "reading" && isUpToDate(work) ? "upToDate" : work.state;
}

/** The site to open: the last one read, among those of the work. */
export function preferredSource(work: Work, usable: (source: Source) => boolean = () => true) {
  return work.sources
    .filter(usable)
    .toSorted((a, b) => (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0))
    .at(0);
}

export interface ResumeTarget {
  url: string;
  siteId: string;
  /**
   * `position`: the unfinished chapter, at its page. `next`: the next chapter. `last`: the last
   * read chapter, because the next one's address is unknown (the site's button leads to it).
   * `work`: the page of the work.
   */
  kind: "position" | "next" | "last" | "work";
  /** Work number of the chapter opened, null for the page of the work. */
  chapter: number | null;
}

/** What "resume" opens. `siteId` forces a site ("read on ..."). */
export function resumeTarget(work: Work, siteId?: string): ResumeTarget | null {
  const { position } = work;
  if (position && !isRead(work, position.chapter) && (!siteId || position.siteId === siteId)) {
    const { url, chapter } = position;
    return { url, siteId: position.siteId, kind: "position", chapter };
  }
  const source = siteId
    ? work.sources.find((candidate) => candidate.siteId === siteId)
    : preferredSource(work);
  if (!source) {
    return null;
  }
  const find = (n: number) => source.chapters.find((c) => toWorkNumber(source, c.n) === n)?.url;
  const next = nextChapter(work);
  const nextUrl = find(next);
  if (nextUrl) {
    return { url: nextUrl, siteId: source.siteId, kind: "next", chapter: next };
  }
  // No chapter 11, but 11.1 and 11.2.
  const part = source.chapters
    .map((c) => ({ url: c.url, n: toWorkNumber(source, c.n) }))
    .filter(({ n }) => n > work.readThrough && n < next + 1 && n % 1 > 0 && n % 1 < 0.45)
    .toSorted((a, b) => a.n - b.n)[0];
  if (part) {
    return { url: part.url, siteId: source.siteId, kind: "next", chapter: part.n };
  }
  const last = lastRead(work);
  const lastUrl = last > 0 ? find(last) : undefined;
  if (lastUrl) {
    return { url: lastUrl, siteId: source.siteId, kind: "last", chapter: last };
  }
  return { url: source.url, siteId: source.siteId, kind: "work", chapter: null };
}
