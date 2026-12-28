import type { Source, Work } from "./model";

/** Reading rules. Pure functions, in the work's own chapter numbers unless stated otherwise. */

export const toWorkNumber = (source: Pick<Source, "offset">, siteNumber: number): number =>
  Math.max(0, siteNumber - source.offset);

export const toSiteNumber = (source: Pick<Source, "offset">, workNumber: number): number =>
  workNumber + source.offset;

export function isRead(work: Pick<Work, "readThrough" | "extra">, chapter: number): boolean {
  return (chapter > 0 && chapter <= work.readThrough) || work.extra.includes(chapter);
}

/** Furthest chapter ever read, whatever the gaps before it; 0 when nothing is read. */
export function maxRead(work: Pick<Work, "readThrough" | "extra">): number {
  return Math.max(work.readThrough, ...work.extra);
}

/** Number of whole chapters read. */
export function countRead(work: Pick<Work, "readThrough" | "extra">): number {
  return Math.floor(work.readThrough) + work.extra.filter((n) => n >= 1 && n % 1 === 0).length;
}

export type Reading = Pick<Work, "readThrough" | "extra" | "reread">;

/** The bookmark of a new reading, null when the work is not being read again. */
export const rereadOf = (work: Reading): Work["reread"] =>
  work.reread && work.reread.chapter < maxRead(work) ? work.reread : null;

/** Last chapter read: behind the furthest one while the work is read again. */
export const currentRead = (work: Reading): number => rereadOf(work)?.chapter ?? maxRead(work);

/** Every chapter up to this one is read, in the current reading. */
const readUpTo = (work: Reading): number => rereadOf(work)?.chapter ?? work.readThrough;

/** Chapter to read now: the first unread one, or the next one to read again. */
export function nextChapter(work: Reading): number {
  return Math.floor(readUpTo(work)) + 1;
}

/** Chapter that "resume" leads to: the last one read when there is no next one yet. */
export function resumeChapter(work: Work): number {
  const next = openPosition(work)?.chapter ?? nextChapter(work);
  return !rereadOf(work) && isUpToDate(work) ? maxRead(work) : next;
}

/** The chapter follows the last one read again. */
const followsReread = (chapter: number, last: number): boolean =>
  chapter > last && wholeOf(chapter) <= Math.floor(last) + 1;

/** Finishing this chapter moves the progress: it is unread, or the next one to read again. */
export function isToRead(work: Reading, chapter: number): boolean {
  const reread = rereadOf(work);
  return reread
    ? followsReread(chapter, reread.chapter) || reread.position?.chapter === chapter
    : !isRead(work, chapter);
}

/** The saved place in the chapter being read, when it is not finished. */
export function openPosition(work: Reading & Pick<Work, "position">): Work["position"] {
  const reread = rereadOf(work);
  const position = reread ? reread.position : work.position;
  return position && isToRead(work, position.chapter) ? position : null;
}

/** Opening `chapter` does not continue the reading: the user must say what it means. */
export function isElsewhere(work: Reading & Pick<Work, "position">, chapter: number): boolean {
  if (openPosition(work)?.chapter === chapter) {
    return false;
  }
  const reread = rereadOf(work);
  if (reread) {
    return chapter !== reread.chapter && !followsReread(chapter, reread.chapter);
  }
  return isJump(work, chapter) || (isRead(work, chapter) && chapter < maxRead(work));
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
  return !isRead(work, chapter) && wholeOf(chapter) > Math.floor(maxRead(work)) + 1;
}

/** All known chapters are read. */
export function isUpToDate(work: Pick<Work, "readThrough" | "extra" | "total">): boolean {
  return work.total !== null && work.total > 0 && work.readThrough >= work.total;
}

export const GROUPS = ["reading", "upToDate", "todo", "paused", "done"] as const;
export type Group = (typeof GROUPS)[number];

/** Where a work is displayed: "up to date" and "read again" are deduced, never stored. */
export function groupOf(work: Work): Group {
  if (rereadOf(work)) {
    return "reading";
  }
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
  const position = openPosition(work);
  if (position && (!siteId || position.siteId === siteId)) {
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
    .filter(({ n }) => n > readUpTo(work) && n < next + 1 && n % 1 > 0 && n % 1 < 0.45)
    .toSorted((a, b) => a.n - b.n)[0];
  if (part) {
    return { url: part.url, siteId: source.siteId, kind: "next", chapter: part.n };
  }
  const last = currentRead(work);
  const lastUrl = last > 0 ? find(last) : undefined;
  if (lastUrl) {
    return { url: lastUrl, siteId: source.siteId, kind: "last", chapter: last };
  }
  return { url: source.url, siteId: source.siteId, kind: "work", chapter: null };
}
