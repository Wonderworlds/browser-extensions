import { fold } from "../text";
import { CHAPTER_WORD, MAX_CHAPTER } from "./numbers";

/**
 * What an address says about a work, without any knowledge of the site.
 *
 * The key is the slug of the work, without the domain nor the generic folder in front of it
 * ("manga", "series"): many sites use "/manga/slug" for the work and "/slug-chapter-12" for its
 * chapters, and both must give the same key. Only "novel" is kept, because a site can have the
 * novel and the comic of the same story.
 */
export interface Address {
  kind: "chapter" | "work" | "other";
  key: string | null;
  /** null in a chapter when the address only has an identifier. */
  chapter: number | null;
  /** Path of the work's page, when it can be deduced. */
  workPath: string | null;
  /** "/slug-chapter-12-some-words": could also be an article. The content must confirm it. */
  loose: boolean;
}

const OTHER: Address = { kind: "other", key: null, chapter: null, workPath: null, loose: false };

const set = (words: string) => new Set(words.split(" "));

const NOVEL = set("novel novels roman romans light-novel light-novels lightnovel webnovel ln");
const FOLDERS = new Set([
  ...NOVEL,
  ...set(
    "manga mangas manhwa manhwas manhua manhuas comic comics webtoon webtoons webcomic toon bd " +
      "series serie title titles book books livre story stories fiction oeuvre oeuvres work works " +
      "project projects projet projets catalogue category",
  ),
]);
/** Folders of the reader: "/read/slug/12" exists, but "/read/slug" is not the work's page. */
const READER = set(
  "read reader read-online lire lecture lecture-en-ligne lecteur view viewer online scan scans",
);
const CHAPTER_FOLDER = new RegExp(`^${CHAPTER_WORD}$`);
/** First folder of pages that are never about one work. */
const ELSEWHERE = set(
  "news blog blogs article articles actualite actualites actu forum forums community wiki help " +
    "faq about contact user users account profile login register settings bookmark bookmarks " +
    "library favorites search recherche tag tags genre genres author authors auteur artist " +
    "artists group groups team teams collections ranking privacy terms api wp-content",
);
/** Not the slug of a work, when found right after the folder. */
const LISTING = new Set([
  ...ELSEWHERE,
  ...set(
    "page list all latest popular trending new completed ongoing updates random az a-z top " +
      "category categories liste populaire nouveautes",
  ),
]);
/** Sections of the page of a work. */
const TABS = set(
  "chapters chapitres episodes reviews comments commentaires characters info details art " +
    "recommendations list stats all-chapters page",
);
const LANGUAGE =
  /^(?:en|fr|es|de|it|pt|ru|id|vi|th|tr|pl|ar|ko|ja|jp|kr|cn|zh|vf|vo|us|uk)(?:-[a-z]{2,4})?$/;
const VOLUME = /^(?:volume|vol|v|tome|t|season|saison|s)[-_.]?\d+$/;
/** Its chapters start again at 1: another work. */
const LATER_SEASON = /^(?:season|saison|s)[-_.]?0*(?:[2-9]|[1-9]\d+)$/;
const YEAR = /^(?:19|20)\d{2}$/;
const DIGITS = /^\d+$/;

const ARTICLE =
  /release|date|spoiler|recap|review|delay|leak|explained|sortie|resume|critique|theor|predict|discussion|preview/;
const HARMLESS_END =
  /^(?:page-?\d+|\d{1,3}|raws?|end|fin|final|finale|eng(?:lish)?|fr|en|vf|vostfr|scan|hd|v\d|online)(?:-(?:page-?)?\d+)?$/;

const START = new RegExp(
  `^(?:(?:volume|vol|v|tome|t|season|saison|s)[-_.]?\\d+[-_.]+)?${CHAPTER_WORD}[-_. ]?(\\d+(?:\\.\\d{1,2})?)(?=$|[-_.])(.*)$`,
);
const INSIDE = new RegExp(`^(.*)[-_.]${CHAPTER_WORD}[-_.]?(\\d+(?:\\.\\d{1,2})?)(?=$|[-_.])(.*)$`);

const plausible = (n: number) => Number.isFinite(n) && n <= MAX_CHAPTER;

interface ChapterSegment {
  /** What precedes the word "chapter": an identifier or the slug of the work. */
  before: string;
  chapter: number;
  after: string;
}

/** "chapter-12", "1864292-chapter-12", "some-work-chapitre-12-5", "vol-2-ch-15". */
export function chapterInSegment(segment: string): ChapterSegment | null {
  const start = START.exec(segment);
  // Greedy: the last "chapter" counts ("the-last-chapter-3-chapter-12").
  const inside = start ? null : INSIDE.exec(segment);
  const [before, digits, rest] = start
    ? ["", start[1], start[2]]
    : [inside?.[1] ?? "", inside?.[2], inside?.[3]];
  if (!digits || !plausible(Number(digits))) {
    return null;
  }
  const decimal = digits.includes(".") ? null : /^[-_]([1-9])(?=$|[-_]page)(.*)$/.exec(rest ?? "");
  return {
    before: before.replace(/[-_.]+(?:volume|vol|v|tome)[-_.]?\d+$/, ""),
    chapter: Number(decimal ? `${digits}.${decimal[1]}` : digits),
    after: (decimal ? (decimal[2] ?? "") : (rest ?? "")).replace(/^[-_.]+/, ""),
  };
}

function decode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

interface WorkPart {
  /** Slug of the work, sometimes with its identifier: ["123", "some-work"]. */
  parts: string[];
  /** The slug follows a known folder. */
  foldered: boolean;
  novel: boolean;
  /** Number of raw segments up to the end of the slug. */
  end: number;
  /** The folder is the one of the reader. */
  reader: boolean;
}

/** Finds the slug among the segments that precede the chapter. */
function workPart(segments: readonly string[]): WorkPart {
  const isFolder = (s: string) => FOLDERS.has(s) || READER.has(s) || CHAPTER_FOLDER.test(s);
  let start = 0;
  let end = segments.length;
  const first = segments.findIndex(isFolder);
  if (first >= 0) {
    start = first + 1;
    // "/read/manga/slug", but "/manga/comic" is a work called "comic".
    while (start < end - 1 && isFolder(segments[start] ?? "")) {
      start += 1;
    }
  }
  const noise = (s: string) => (VOLUME.test(s) && !LATER_SEASON.test(s)) || LANGUAGE.test(s);
  const tab = segments.findIndex((s, i) => i > start && TABS.has(s));
  if (tab > 0) {
    end = tab;
  }
  while (end - 1 > start && noise(segments[end - 1] ?? "")) {
    end -= 1;
  }
  const folders = segments.slice(0, start);
  return {
    parts: segments.slice(start, end).filter((s, i) => i === 0 || !noise(s)),
    foldered: first >= 0,
    novel: folders.some((s) => NOVEL.has(s)),
    end,
    reader: folders.length > 0 && !folders.some((s) => FOLDERS.has(s)),
  };
}

const keyOf = (parts: readonly string[], novel: boolean) =>
  `${novel ? "/novel" : ""}/${parts.join("/")}`.normalize("NFC").slice(0, 1_000);

const WORK_PARAMS = [
  "title_no",
  "titleid",
  "title_id",
  "manga_id",
  "mangaid",
  "manga",
  "series_id",
  "seriesid",
  "series",
  "comic_id",
  "comic",
  "novel",
  "book_id",
  "bookid",
  "slug",
];
const CHAPTER_PARAMS = ["episode_no", "chapter", "chapter_no", "chap", "ch", "episode", "ep", "no"];

/** "viewer?title_no=95&episode_no=12", "/read/slug?chapter=12". */
function fromQuery(url: URL, path: WorkPart): Address | null {
  const params = new Map([...url.searchParams].map(([name, value]) => [name.toLowerCase(), value]));
  const workName = WORK_PARAMS.find((name) => params.get(name));
  const chapterName = CHAPTER_PARAMS.find((name) => /^\d+(?:\.\d+)?$/.test(params.get(name) ?? ""));
  // "no" alone is too vague ("?no=3").
  const value = chapterName && (chapterName !== "no" || workName) ? params.get(chapterName) : null;
  const chapter = value && plausible(Number(value)) ? Number(value) : null;
  if (workName) {
    const key = `?${workName}=${fold(params.get(workName) ?? "")}`.slice(0, 1_000);
    return chapter === null
      ? { ...OTHER, kind: "work", key, workPath: `${url.pathname}${url.search}` }
      : { ...OTHER, kind: "chapter", key, chapter };
  }
  if (chapter === null || path.parts.length === 0) {
    return null;
  }
  const workPath = path.reader ? null : url.pathname;
  return { ...OTHER, kind: "chapter", key: keyOf(path.parts, path.novel), chapter, workPath };
}

/** Drops the language and the date at the beginning: "/fr/...", "/2024/05/...". */
function leadingNoise(segments: readonly string[]): number {
  let index = 0;
  if (segments.length > 1 && LANGUAGE.test(segments[0] ?? "")) {
    index = 1;
  }
  if (YEAR.test(segments[index] ?? "") && DIGITS.test(segments[index + 1] ?? "")) {
    index += 2;
    if (/^\d{1,2}$/.test(segments[index] ?? "") && segments.length > index + 1) {
      index += 1;
    }
  }
  return index;
}

interface Found {
  /** Index of the segment of the chapter. */
  index: number;
  chapter: number | null;
  before: string;
  after: string;
}

/** A number alone after the slug: "/series/slug/12", "/series/slug/12/3" (page 3). */
function bareNumber(segments: readonly string[]): Found | null {
  const { parts, foldered, end } = workPart(segments);
  const start = end - parts.length;
  const offset = parts.findIndex((s, i) => i > 0 && /^\d+(?:\.\d{1,2})?$/.test(s));
  if (!foldered || offset < 1 || YEAR.test(parts[0] ?? "")) {
    return null;
  }
  const n = Number(parts[offset]);
  const found = { index: start + offset, before: "", after: "" };
  if (YEAR.test(parts[offset] ?? "")) {
    return null;
  }
  return { ...found, chapter: plausible(n) ? n : null };
}

/** The chapter named by one segment: "chapter-12", "c012". */
function namedChapter(segment: string, index: number): Omit<Found, "index"> | null {
  const short = index > 0 ? /^c(\d{1,4}(?:\.\d+)?)$/.exec(segment) : null;
  return short ? { chapter: Number(short[1]), before: "", after: "" } : chapterInSegment(segment);
}

/** "/slug/chapter/12", or "/chapter/3f2c-uuid" whose number is not known. */
function folderChapter(segments: readonly string[], index: number): Found | null {
  const segment = segments[index] ?? "";
  const next = segments[index + 1];
  const isFolder = CHAPTER_FOLDER.test(segment) || segment === "viewer" || segment === "reader";
  if (!isFolder || !next) {
    return null;
  }
  const isNumber = index > 0 && /^\d+(?:\.\d+)?$/.test(next) && plausible(Number(next));
  // "/reader/manga/slug/12": the work is still to come.
  return isNumber || !workPart(segments.slice(index + 1)).foldered
    ? { index, chapter: isNumber ? Number(next) : null, before: "", after: "" }
    : null;
}

function findChapter(segments: readonly string[]): Found | null {
  let unnumbered: Found | null = null;
  for (const [index, segment] of segments.entries()) {
    const named = namedChapter(segment, index);
    if (named) {
      // "/slug/chapter/234567/chapter-12": the slug stops at the first one.
      return { index: unnumbered?.index ?? index, ...named };
    }
    const found: Found | null = unnumbered ? null : folderChapter(segments, index);
    if (found && found.chapter !== null) {
      return found;
    }
    unnumbered ??= found;
  }
  return unnumbered ?? bareNumber(segments);
}

const isSlug = (text: string) => /\p{L}{2}/u.test(text) && !/^[\da-f]+$/.test(text);

/** Understands the address of a page. Never throws. */
export function readAddress(href: string): Address {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return OTHER;
  }
  if (!/^https?:$/.test(url.protocol)) {
    return OTHER;
  }
  const raw = url.pathname.split("/").filter(Boolean);
  const all = raw.map((s) => fold(decode(s)).replace(/\.(?:html?|php|aspx?)$/, ""));
  const skipped = leadingNoise(all);
  const segments = all.slice(skipped);
  if (ELSEWHERE.has(segments[0] ?? "")) {
    return OTHER;
  }
  const pathOf = (end: number) => `/${raw.slice(0, skipped + end).join("/")}`;
  const found = findChapter(segments);
  const query = fromQuery(url, workPart(segments));
  // An explicit identifier ("title_no=95") is surer than the path.
  if (query && (!found || found.chapter === null || /^\?\w+(?:no|id)=/.test(query.key ?? ""))) {
    return query;
  }
  return found ? chapterAddress(segments, found, pathOf) : workAddress(segments, pathOf);
}

function chapterAddress(
  segments: readonly string[],
  found: Found,
  pathOf: (end: number) => string,
): Address {
  const { index, chapter, before, after } = found;
  const work = workPart(segments.slice(0, index));
  const result: Address = { ...OTHER, kind: "chapter", chapter };
  const inFolder = work.parts.length > 0 && (work.foldered || !isSlug(before));
  if (inFolder) {
    if (LISTING.has(work.parts[0] ?? "")) {
      return OTHER;
    }
    return {
      ...result,
      key: keyOf(work.parts, work.novel),
      workPath: work.reader ? null : pathOf(work.end),
    };
  }
  if (isSlug(before)) {
    return ARTICLE.test(after)
      ? OTHER
      : {
          ...result,
          key: keyOf([before], work.novel),
          loose: after !== "" && !HARMLESS_END.test(after),
        };
  }
  return result;
}

function workAddress(segments: readonly string[], pathOf: (end: number) => string): Address {
  const work = workPart(segments);
  const [first] = work.parts;
  if (!work.foldered || !first || work.parts.length > 2 || LISTING.has(first)) {
    return OTHER;
  }
  return {
    ...OTHER,
    kind: "work",
    key: keyOf(work.parts, work.novel),
    workPath: pathOf(work.end),
  };
}

/** `to` is a later chapter of the same work: the user went to the next one. */
export function isLaterChapter(from: string, to: string): boolean {
  const a = readAddress(from);
  const b = readAddress(to);
  return a.chapter !== null && b.chapter !== null && a.key === b.key && b.chapter > a.chapter;
}

/** Absolute http(s) address, null for "#", "javascript:" and invalid values. */
export function absoluteUrl(value: string | null | undefined, base: string): string | null {
  if (!value || value.startsWith("#")) {
    return null;
  }
  try {
    const url = new URL(value, base);
    return /^https?:$/.test(url.protocol) && url.href.length <= 4_000 ? url.href : null;
  } catch {
    return null;
  }
}
