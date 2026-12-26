/** Reading numbers in the texts of a page: "Ch. 12.5", "Chapitre n° 7", "12 / 140". */

/** Highest number accepted as a chapter: above, it is an identifier. */
export const MAX_CHAPTER = 9_999;

/** Words that announce a chapter, for texts and addresses (without accents). */
export const CHAPTER_WORD = "(?:chapters?|chapitres?|chap|ch|episodes?|ep|capitulos?|cap|kapitel)";

const NUMBER = String.raw`(\d+(?:[.,]\d{1,2})?)`;
const CHAPTER_TEXT = new RegExp(
  String.raw`(?<![\p{L}\p{N}])${CHAPTER_WORD}\s*(?:[.:#-]\s*)?(?:n\s?[°o]\s*)?${NUMBER}(?!\d)`,
  "iu",
);
const ANY_NUMBER = new RegExp(NUMBER);

const stripAccents = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "");

export function toNumber(text: string | undefined): number | null {
  if (!text) {
    return null;
  }
  const value = Number(text.replace(",", "."));
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/** 12 for "Vol. 2 Chapter 12: The duel"; null without a word for "chapter". */
export function chapterInText(text: string): number | null {
  const value = toNumber(CHAPTER_TEXT.exec(stripAccents(text))?.[1]);
  return value !== null && value <= MAX_CHAPTER ? value : null;
}

/** The chapter announced by a text, else its first number. */
export function firstNumber(text: string): number | null {
  const value = chapterInText(text) ?? toNumber(ANY_NUMBER.exec(text)?.[1]);
  return value !== null && value <= 100_000 ? value : null;
}

export interface Progress {
  read: number | null;
  total: number | null;
}

const OF = String.raw`\s*(?:\/|of|out of|sur|de)\s*`;
const PAIR = new RegExp(
  String.raw`(?<![\d/.,])${NUMBER}${OF}(\d+(?:[.,]\d{1,2})?|\?|-)(?![\d/])`,
  "iu",
);
const LAST_READ = new RegExp(
  String.raw`(?<!\p{L})(?:last read|read up to|progress|progression|avancement|dernier lu|deja lu|lu|read)(?!\p{L})[^\d]{0,20}?${NUMBER}(?!\d)`,
  "iu",
);
/** Followed by a unit that is not a chapter: "Read 3 days ago". */
const TIME_AFTER =
  /^\s*(?:s|m|h|d|w|j|sec|min|hour|day|week|month|year|heure|jour|semaine|mois|an)s?\b/i;

/** What a row of a reading list says: "Ch. 12 / 140", "Read 12 of 77", "Last read: 12". */
export function progressInText(raw: string): Progress {
  const text = stripAccents(raw);
  const pair = PAIR.exec(text);
  const [read, total] = [toNumber(pair?.[1]), toNumber(pair?.[2]?.replace(/[?-]/, ""))];
  if (read !== null && (total === null || read <= total) && !/rating|score|note/i.test(text)) {
    return { read, total };
  }
  const last = LAST_READ.exec(text);
  if (last && !TIME_AFTER.test(text.slice(last.index + last[0].length))) {
    return { read: toNumber(last[1]), total: null };
  }
  return { read: null, total: chapterInText(text) };
}

export interface PageIndicator {
  page: number;
  pages: number;
  /** The text says "page": it cannot be a counter of chapters. */
  named: boolean;
}

/** "Page 3 / 20", "3 of 20", "3/20". The whole text must be the indicator. */
export function pageIndicator(raw: string): PageIndicator | null {
  const match = /^\s*(pages?|p\.?)?\s*(\d{1,4})\s*(?:\/|of|sur)\s*(\d{1,4})\s*(pages?)?\s*$/i.exec(
    raw,
  );
  const page = Number(match?.[2]);
  const pages = Number(match?.[3]);
  return match && page >= 1 && page <= pages
    ? { page, pages, named: Boolean(match[1] ?? match[4]) }
    : null;
}
