import { absoluteUrl, readAddress } from "./address";
import { MAX_CHAPTER } from "./numbers";

/**
 * Data that sites leave in the page for their own scripts: JSON blocks (Next.js, Nuxt, custom)
 * and JSON-LD. Field names vary, the shape does not: an object with a title and the address, or
 * the slug, of the work.
 */

type Json = Record<string, unknown>;

const MAX_LENGTH = 4_000_000;
const MAX_NODES = 60_000;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function parseScripts(doc: Document, selector: string): unknown[] {
  const found: unknown[] = [];
  for (const script of doc.querySelectorAll(selector)) {
    const text = script.textContent ?? "";
    if (text.length > 1 && text.length < MAX_LENGTH) {
      try {
        found.push(JSON.parse(text));
      } catch {
        // Not JSON after all.
      }
    }
  }
  return found;
}

/** Every object and string below `root`, breadth first, within a limit. */
function walk(root: unknown, maxDepth: number): (Json | string)[] {
  const all: unknown[] = [root];
  let start = 0;
  for (let depth = 0; depth < maxDepth && all.length < MAX_NODES; depth += 1) {
    const level = all.slice(start);
    start = all.length;
    for (const value of level) {
      if (typeof value === "object" && value !== null && all.length < MAX_NODES) {
        all.push(...Object.values(value).slice(0, MAX_NODES));
      }
    }
  }
  return all.filter((value) => typeof value === "string" || isObject(value));
}

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;

const firstOf = <T>(item: Json, names: readonly string[], read: (value: unknown) => T | null) => {
  for (const name of names) {
    const value = read(item[name]);
    if (value !== null) {
      return value;
    }
  }
  return null;
};

function image(value: unknown): string | null {
  if (Array.isArray(value)) {
    return image(value[0]);
  }
  return isObject(value)
    ? firstOf(value, ["large", "url", "contentUrl", "original", "medium", "src"], text)
    : text(value);
}

/** ["A", "B"], [{ title: "A" }], { en: "A" } or "A". */
function texts(value: unknown): string[] {
  if (typeof value === "string") {
    return value.trim() ? [value.trim()] : [];
  }
  if (typeof value !== "object" || value === null) {
    return [];
  }
  return Object.values(value).flatMap((item) =>
    typeof item === "string"
      ? texts(item)
      : isObject(item)
        ? texts(firstOf(item, ["title", "name"], text) ?? Object.values(item).find(text))
        : [],
  );
}

/** "A, B", { name: "A" }, or a list of them. An object without a name says nothing. */
function names(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => (Array.isArray(item) ? [] : names(item)));
  }
  const name = isObject(value) ? firstOf(value, ["name", "title"], text) : text(value);
  return name === null ? [] : isObject(value) ? [name] : name.split(",");
}

const number = (value: unknown): number | null => {
  const n = typeof value === "string" && value.trim() ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) && n > 0 && n <= MAX_CHAPTER ? n : null;
};

const TITLE = ["title", "name", "seriesTitle", "mangaTitle"];
const ALT = [
  "altTitles",
  "alt_titles",
  "alternativeTitles",
  "alternative_titles",
  "alternateName",
  "otherNames",
  "other_names",
  "synonyms",
];
const COVER = [
  "poster",
  "cover",
  "coverUrl",
  "cover_url",
  "coverImage",
  "thumbnail",
  "thumbnailUrl",
  "image",
];
const STATUS = ["status", "publicationStatus", "creativeWorkStatus"];
const TOTAL = [
  "latestChapter",
  "latest_chapter",
  "lastChapter",
  "last_chapter",
  "finalChapter",
  "final_chapter",
  "chapterCount",
  "chaptersCount",
  "chapter_count",
  "chapters_count",
  "totalChapters",
  "total_chapters",
];
const TAGS = ["genres", "genre", "tags", "themes", "theme", "categories", "demographics"];
const AUTHORS = [
  "authors",
  "author",
  "writers",
  "writer",
  "mangaka",
  "creators",
  "creator",
  "artists",
  "artist",
  "illustrator",
];
const ADDRESS = ["url", "href", "link", "path", "permalink", "@id"];
const SLUG = ["slug", "hid", "hash_id", "slug_id"];

export interface EmbeddedWork {
  title: string | null;
  altTitles: string[];
  cover: string | null;
  status: string | null;
  total: number | null;
  tags: string[];
  authors: string[];
  /** Every address found inside the object: chapters, public databases. */
  urls: string[];
}

function isWorkOf(item: Json, key: string, base: string): boolean {
  if (firstOf(item, TITLE, text) === null) {
    return false;
  }
  const sameAddress = ADDRESS.some((name) => {
    const url = absoluteUrl(text(item[name]), base);
    const address = url ? readAddress(url) : null;
    return address?.kind === "work" && address.key === key;
  });
  const slug = key.split("/").at(-1);
  const known = [...ALT, ...COVER, ...STATUS, ...TOTAL].some((name) => item[name] !== undefined);
  return sameAddress || (known && SLUG.some((name) => text(item[name])?.toLowerCase() === slug));
}

function toWork(item: Json, base: string): EmbeddedWork {
  const totals = TOTAL.map((name) => number(item[name])).filter((n) => n !== null);
  const urls: string[] = [];
  for (const value of walk(item, 4)) {
    const url = typeof value === "string" && /^(?:https?:\/\/|\/)\S+$/.test(value);
    const absolute = url ? absoluteUrl(value, base) : null;
    if (absolute) {
      urls.push(absolute);
    }
  }
  return {
    title: firstOf(item, TITLE, text),
    altTitles: ALT.flatMap((name) => texts(item[name])),
    cover: absoluteUrl(firstOf(item, COVER, image), base),
    status: firstOf(item, STATUS, text),
    // "Action, Drama" is sometimes a single text.
    tags: TAGS.flatMap((name) => texts(item[name])).flatMap((tag) => tag.split(/[,;|]/)),
    authors: AUTHORS.flatMap((name) => names(item[name])),
    total: totals.length > 0 ? Math.max(...totals) : null,
    urls,
  };
}

/** The work `key` in the JSON blocks of the page. Several objects can describe it: merged. */
export function embeddedWork(doc: Document, key: string, base: string): EmbeddedWork | null {
  const works: EmbeddedWork[] = [];
  for (const root of parseScripts(doc, 'script[type="application/json"]')) {
    for (const item of walk(root, 9)) {
      if (typeof item !== "string" && works.length < 5 && isWorkOf(item, key, base)) {
        works.push(toWork(item, base));
      }
    }
  }
  return works.length === 0 ? null : works.reduce(merge);
}

function merge(a: EmbeddedWork, b: EmbeddedWork): EmbeddedWork {
  return {
    title: a.title ?? b.title,
    altTitles: [...a.altTitles, ...b.altTitles],
    cover: a.cover ?? b.cover,
    status: a.status ?? b.status,
    total: a.total ?? b.total,
    tags: [...a.tags, ...b.tags],
    authors: [...a.authors, ...b.authors],
    urls: [...a.urls, ...b.urls],
  };
}

export interface LinkedData {
  /** The page declares a series, a book, a comic. */
  work: EmbeddedWork | null;
  /** The page declares a news article. */
  article: boolean;
}

const SERIES = /^(?:ComicSeries|BookSeries|CreativeWorkSeries|Book|Manga|ComicStory)$/;
const ISSUE = /^(?:ComicIssue|Chapter|PublicationIssue)$/;
const NEWS = /^(?:NewsArticle|BlogPosting|ReportageNewsArticle|LiveBlogPosting)$/;

const isType = (item: Json, type: RegExp) =>
  [item["@type"]].flat().some((name) => typeof name === "string" && type.test(name));

/** The series described by an object: itself, or the one its chapter belongs to. */
function seriesOf(item: Json): Json | null {
  const parent = isType(item, ISSUE) ? item["isPartOf"] : null;
  return isType(item, SERIES) ? item : isObject(parent) ? parent : null;
}

export function linkedData(doc: Document, base: string): LinkedData {
  const items = parseScripts(doc, 'script[type="application/ld+json"]')
    .flatMap((root) => walk(root, 5))
    .filter((item) => typeof item !== "string");
  const work = items.map(seriesOf).find((item) => item !== null);
  return {
    work: work ? toWork(work, base) : null,
    article: items.some((item) => isType(item, NEWS)),
  };
}
