import type { Work } from "@/lib/model";
import { maxRead, nextChapter, openPosition, toWorkNumber } from "@/lib/progress";

/** Every chapter to list: 1 to the last known one, plus the special numbers met (0, 10.5). */
export function chapterNumbers(work: Work): number[] {
  const known = work.sources.flatMap((source) =>
    source.chapters.map((chapter) => toWorkNumber(source, chapter.n)),
  );
  const special = [...known, ...work.extra, work.readThrough].filter(
    (n) => n % 1 !== 0 || (n === 0 && known.includes(0)),
  );
  const last = Math.floor(
    known.reduce((max, n) => Math.max(max, n), Math.max(work.total ?? 0, maxRead(work))),
  );
  const whole = Array.from({ length: last }, (_, index) => index + 1);
  return special.length === 0 ? whole : [...new Set([...special, ...whole])].sort((a, b) => a - b);
}

/** Chapters whose address is known on at least one site. */
export function openableChapters(work: Work): Set<number> {
  return new Set(
    work.sources.flatMap((source) =>
      source.chapters.map((chapter) => toWorkNumber(source, chapter.n)),
    ),
  );
}

export interface ChapterRange {
  start: number;
  end: number;
}

/** Indexes displayed at first: a few chapters around the one to read. */
export function rangeAround(numbers: readonly number[], work: Work): ChapterRange {
  const target = openPosition(work)?.chapter ?? nextChapter(work);
  const found = numbers.findIndex((n) => n >= target);
  const index = found === -1 ? numbers.length - 1 : found;
  const start = Math.max(0, Math.min(index - 2, numbers.length - 6));
  return { start, end: Math.min(numbers.length, start + 6) };
}
