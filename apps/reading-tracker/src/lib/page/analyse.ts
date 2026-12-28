import type { z } from "@/lib/zod";
import { analysisSchema, type KnownChapter, type PageAnalysis, type Selectors } from "../model";
import { titleKey } from "../text";
import { type Address, absoluteUrl, readAddress } from "./address";
import { cleanAuthors, pageAuthors } from "./authors";
import { type ChapterList, readChapters } from "./chapters";
import { isComplete, metaImage, pageAltTitles, pageCover, pageStatus } from "./details";
import {
  imageUrl,
  isAside,
  metaContent,
  type PageLink,
  pageLinks,
  queryFirst,
  textOf,
} from "./dom";
import { type EmbeddedWork, embeddedWork, linkedData } from "./embedded";
import { externalIds } from "./ids";
import { chapterInText, firstNumber } from "./numbers";
import { cleanTags, pageTags } from "./tags";
import { cleanTitle, pickTitle, type SiteNames, slugScore } from "./titles";
import { findIndicator, findZone, saysNotFound, type Zone } from "./zone";

export interface PageReading {
  analysis: PageAnalysis;
  /** Reading area, to follow the scrolling. Only for chapters. */
  zone: Zone | null;
}

/** Address without its hash, short enough to be sent. */
export function pageUrl(href: string): string {
  const url = new URL(href);
  url.hash = "";
  if (url.href.length > 4_000) {
    url.search = "";
  }
  return url.href.length > 4_000 ? `${url.origin}/` : url.href;
}

function emptyAnalysis(url: string): PageAnalysis {
  return {
    url,
    origin: new URL(url).origin,
    kind: "other",
    key: null,
    workUrl: null,
    title: null,
    altTitles: [],
    cover: null,
    chapter: null,
    total: null,
    complete: null,
    externalIds: {},
    tags: [],
    authors: [],
    chapters: [],
    pages: 0,
    hasZone: false,
    missing: false,
  };
}

interface Context {
  doc: Document;
  url: string;
  selectors: Selectors;
  site: SiteNames;
  links: PageLink[];
}

/** Link to the page of the work, when the address of the chapter does not name the work. */
function findWorkLink(context: Context): PageLink | null {
  const { doc, links } = context;
  const works = links.filter(({ address, element }) => {
    const inBreadcrumb = element.closest("[class*=breadcrumb], [aria-label*=readcrumb]");
    return address.kind === "work" && (inBreadcrumb || !isAside(element));
  });
  const title = titleKey(doc.title);
  const named = works.filter(({ element }) => {
    const text = titleKey(textOf(element));
    return text.length > 1 && title.includes(text);
  });
  const keys = new Set((named.length > 0 ? named : works).map(({ address }) => address.key));
  // Several works and nothing to choose: it is a list.
  return keys.size === 1 ? ((named.length > 0 ? named : works)[0] ?? null) : null;
}

/** A chapter number from the texts, when the address has none. */
function chapterFromTexts({ doc }: Context): number | null {
  const selected = [...doc.querySelectorAll<HTMLOptionElement>("select option")].filter(
    (option) => option.selected && chapterInText(textOf(option)) !== null,
  );
  const texts = [
    doc.title,
    metaContent(doc, "og:title") ?? "",
    ...[...doc.querySelectorAll("h1, h2")].slice(0, 4).map((h) => textOf(h)),
    ...(selected.length === 1 ? [textOf(selected[0])] : []),
  ];
  return texts.map(chapterInText).find((n) => n !== null) ?? null;
}

function readTitle(
  context: Context,
  kind: "chapter" | "work",
  key: string | null,
  found: (EmbeddedWork | null)[],
): string | null {
  const { doc, selectors, site, links } = context;
  const clean = (text: string | null | undefined) => cleanTitle(text, site);
  const chosen = queryFirst(doc, selectors.title);
  const fromUser = chosen && (clean(textOf(chosen)) ?? clean(imageTitle(chosen)));
  if (fromUser) {
    return fromUser;
  }
  const workLinks = links
    .filter(({ address }) => address.kind === "work" && address.key === key)
    .flatMap(({ element }) => [textOf(element), element.getAttribute("title")])
    .map(clean)
    // "Information", "Back to the series": a link to the work without its title.
    .filter((text) => text !== null && slugScore(text, key) >= 0.4);
  const headings = [...doc.querySelectorAll("h1")]
    .filter((heading) => !isAside(heading))
    .map((heading) => clean(textOf(heading)));
  const metas = [metaContent(doc, "og:title"), doc.title].map(clean);
  const own = kind === "work" ? [...headings, ...metas] : [...workLinks, ...metas, ...headings];
  return pickTitle([...found.map((work) => clean(work?.title)), ...own], key);
}

const imageTitle = (element: Element) =>
  element.getAttribute("alt") ?? element.querySelector("img")?.getAttribute("alt");

function uniqueTitles(titles: readonly string[], title: string | null): string[] {
  const seen = new Set([titleKey(title ?? "")]);
  return titles
    .map((alt) => alt.replace(/\s+/g, " ").trim())
    .filter((alt) => {
      const key = titleKey(alt);
      const isNew = key.length > 1 && alt.length <= 500 && !seen.has(key);
      seen.add(key);
      return isNew;
    })
    .slice(0, 100);
}

function readWorkUrl(context: Context, address: Address, key: string | null): string | null {
  if (address.kind === "work") {
    return address.workPath ? absoluteUrl(address.workPath, context.url) : context.url;
  }
  const link = context.links.find((l) => l.address.kind === "work" && l.address.key === key);
  return key === null ? null : (link?.url ?? absoluteUrl(address.workPath, context.url));
}

/** The address looks like a work: something in the page must confirm it. */
function isWorkPage(context: Context, list: ChapterList, found: (EmbeddedWork | null)[]): boolean {
  const type = metaContent(context.doc, "og:type") ?? "";
  return (
    list.chapters.length > 0 ||
    list.numbers.length > 0 ||
    found.some((work) => work !== null) ||
    /^(?:book|books\.book|comic|manga|novel)/i.test(type) ||
    pageStatus(context.doc) !== null
  );
}

/** Keeps a value only if it is valid: one bad value must not lose the rest. */
function valid<S extends z.ZodType>(schema: S, value: unknown, fallback: z.output<S>) {
  const result = schema.safeParse(value);
  return result.success ? result.data : fallback;
}

function validated(analysis: PageAnalysis): PageAnalysis {
  const { shape } = analysisSchema;
  const safe = emptyAnalysis(analysis.url);
  return {
    ...analysis,
    key: valid(shape.key, analysis.key, null),
    workUrl: valid(shape.workUrl, analysis.workUrl, null),
    title: valid(shape.title, analysis.title, null),
    altTitles: valid(shape.altTitles, analysis.altTitles, safe.altTitles),
    cover: valid(shape.cover, analysis.cover, null),
    chapter: valid(shape.chapter, analysis.chapter, null),
    total: valid(shape.total, analysis.total, null),
    externalIds: valid(shape.externalIds, analysis.externalIds, {}),
    tags: valid(shape.tags, analysis.tags, []),
    authors: valid(shape.authors, analysis.authors, []),
    chapters: valid(shape.chapters, analysis.chapters, []),
  };
}

/** Finds which work and which kind of page this is, then reads them. */
function readContent(context: Context, address: Address): PageReading {
  const { doc, url, selectors } = context;
  const typed = firstNumber(textOf(queryFirst(doc, selectors.chapter)));
  const ld = linkedData(doc, url);
  if (address.kind === "other" && typed === null) {
    return ld.article ? notAPage(context, false) : readUnnamed(context);
  }
  const key = address.key ?? findWorkLink(context)?.address.key ?? null;
  if (address.kind === "other" && key === null) {
    return notAPage(context);
  }
  const embedded = key === null ? null : embeddedWork(doc, key, url);
  const target = { address, key, embedded, found: [embedded, ld.work] };
  return address.kind === "work" ? readWork(context, target) : readChapter(context, target, typed);
}

const notAPage = ({ doc, url }: Context, missing = saysNotFound(doc)): PageReading => ({
  analysis: { ...emptyAnalysis(url), missing },
  zone: null,
});

interface Target {
  address: Address;
  key: string | null;
  embedded: EmbeddedWork | null;
  /** What the data of the page says, surest first. */
  found: (EmbeddedWork | null)[];
}

const listOf = ({ doc, url, links }: Context, { key, found }: Target, isWorkPage: boolean) =>
  readChapters({
    doc,
    base: url,
    key,
    links,
    urls: found.flatMap((work) => work?.urls ?? []),
    isWorkPage,
  });

function readWork(context: Context, target: Target): PageReading {
  const list = listOf(context, target, true);
  const missing = saysNotFound(context.doc, list.chapters.length > 0);
  if (!missing && !isWorkPage(context, list, target.found)) {
    return notAPage(context, false);
  }
  return {
    analysis: { ...readCommon(context, target, "work", list, null), missing },
    zone: null,
  };
}

function readChapter(context: Context, target: Target, typed: number | null): PageReading {
  const { doc, url, selectors } = context;
  const { address, key } = target;
  const list = listOf(context, target, false);
  const zone = findZone(doc, url, address, selectors.zone);
  const images = zone?.images.length ?? 0;
  if (address.loose && images === 0 && list.chapters.length === 0) {
    return notAPage(context);
  }
  const chapter = typed ?? address.chapter ?? chapterFromTexts(context);
  const missing = images === 0 && saysNotFound(doc, zone !== null);
  const indicator = images > 0 ? findIndicator(doc, chapter) : null;
  const analysis: PageAnalysis = {
    ...readCommon(context, target, "chapter", list, zone),
    chapter,
    chapters: withCurrent(list.chapters, key === null || missing ? null : chapter, url),
    pages: Math.max(images, indicator?.pages ?? 0),
    hasZone: zone !== null && !missing,
    missing,
    // The texts of an error page do not name the work.
    ...(missing && !target.embedded ? { title: null } : {}),
  };
  return { analysis, zone: missing ? null : zone };
}

/** What the page of a work and its chapters have in common. */
function readCommon(
  context: Context,
  { address, key, embedded, found }: Target,
  kind: "chapter" | "work",
  list: ChapterList,
  zone: Zone | null,
): PageAnalysis {
  const title = readTitle(context, kind, key, found);
  return {
    ...emptyAnalysis(context.url),
    ...readDetails(context, kind, title, found),
    kind,
    key,
    workUrl: readWorkUrl(context, address, key),
    title,
    cover: readCover(context, kind, title, found, zone),
    total: highest([...list.numbers, ...found.map((work) => work?.total ?? null)]),
    externalIds: readIds(context, embedded, found[1] ?? null),
    chapters: list.chapters,
  };
}

function highest(numbers: readonly (number | null)[]): number | null {
  const known = numbers.filter((n) => n !== null);
  return known.length > 0 ? Math.max(...known) : null;
}

/** The address of the displayed chapter is the one the user reads: it replaces the listed one. */
function withCurrent(chapters: KnownChapter[], chapter: number | null, url: string) {
  return chapter === null
    ? chapters
    : [...chapters.filter(({ n }) => n !== chapter), { n: chapter, url }]
        .toSorted((a, b) => a.n - b.n)
        .slice(-5_000);
}

/** Other titles, authors and status: written in the page of the work, or in the data of any page. */
function readDetails(
  { doc }: Context,
  kind: "chapter" | "work",
  title: string | null,
  found: readonly (EmbeddedWork | null)[],
): Pick<PageAnalysis, "altTitles" | "complete" | "tags" | "authors"> {
  const isWork = kind === "work";
  const known = found.map((work) => isComplete(work?.status ?? null)).find((c) => c !== null);
  const authors = cleanAuthors(found.flatMap((work) => work?.authors ?? []));
  const titles = found.flatMap((work) => work?.altTitles ?? []);
  return {
    altTitles: uniqueTitles([...titles, ...(isWork ? pageAltTitles(doc) : [])], title),
    complete: known ?? (isWork ? pageStatus(doc) : null),
    tags: cleanTags([
      ...found.flatMap((work) => work?.tags ?? []),
      ...(isWork ? pageTags(doc) : []),
    ]),
    // The data is surer than the texts: not mixed, a name may be written in two ways.
    authors: authors.length > 0 || !isWork ? authors : pageAuthors(doc),
  };
}

/**
 * An address that says nothing, such as "/some-work" or "/x/8f2a": it is about a work when all
 * the chapters listed below it, or its reading area and its title, say so.
 */
function readUnnamed(context: Context): PageReading {
  const { url, links, doc } = context;
  const { pathname } = new URL(url);
  const path = pathname.replace(/\/$/, "");
  if (path === "" || saysNotFound(doc)) {
    return notAPage(context);
  }
  const keys = new Map<string, number>();
  for (const { address } of links) {
    if (address.kind === "chapter" && address.key) {
      keys.set(address.key, (keys.get(address.key) ?? 0) + 1);
    }
  }
  const slug = decodeURIComponentSafe(path.split("/").at(-1) ?? "").toLowerCase();
  const key = [...keys].find(([k, count]) => count >= 2 && k.split("/").at(-1) === slug)?.[0];
  return key
    ? readContent(context, { kind: "work", key, chapter: null, workPath: pathname, loose: false })
    : notAPage(context);
}

function decodeURIComponentSafe(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function readIds(context: Context, embedded: EmbeddedWork | null, ld: EmbeddedWork | null) {
  const own = externalIds([...(embedded?.urls ?? []), ...(ld?.urls ?? []), context.url]);
  const outside = [...context.doc.querySelectorAll("a[href^=http]")]
    .filter((link) => !isAside(link))
    .map((link) => link.getAttribute("href") ?? "");
  // The data of the page is surer than its links.
  return { ...externalIds(outside), ...own };
}

function readCover(
  context: Context,
  kind: "chapter" | "work",
  title: string | null,
  found: (EmbeddedWork | null)[],
  zone: Zone | null,
): string | null {
  const known = found.map((work) => work?.cover).find((url) => url);
  if (known) {
    return known;
  }
  if (kind === "work") {
    return pageCover(context.doc, context.url, title);
  }
  // In a chapter, the shared image is sometimes its first page.
  const shared = metaImage(context.doc, context.url);
  const pages = zone?.images.map((image) => imageUrl(image, context.url)) ?? [];
  return shared && !pages.includes(shared) && !/logo|default|favicon/i.test(shared) ? shared : null;
}

/** Same as `analysePage`, with the reading area. Never throws. */
export function readPage(doc: Document, href: string, selectors: Selectors = {}): PageReading {
  const url = pageUrl(href);
  try {
    const context: Context = {
      doc,
      url,
      selectors,
      site: { name: metaContent(doc, "og:site_name"), host: new URL(url).hostname },
      links: pageLinks(doc, url),
    };
    const { analysis, zone } = readContent(context, readAddress(url));
    return { analysis: validated(analysis), zone };
  } catch {
    // An unexpected page must never break the extension.
    return { analysis: emptyAnalysis(url), zone: null };
  }
}

export function analysePage(doc: Document, url: string, selectors: Selectors = {}): PageAnalysis {
  return readPage(doc, url, selectors).analysis;
}

const KIND_RANK = { other: 0, work: 1, chapter: 2 };

/** The second reading of the same page knows something more that is worth telling. */
export function isBetter(before: PageAnalysis, after: PageAnalysis): boolean {
  if (KIND_RANK[after.kind] < KIND_RANK[before.kind]) {
    return false;
  }
  const gained = (["key", "title", "cover", "chapter", "workUrl", "complete"] as const).some(
    (name) => before[name] === null && after[name] !== null,
  );
  return (
    gained ||
    after.kind !== before.kind ||
    (after.title !== null && after.title !== before.title) ||
    after.missing !== before.missing ||
    (after.hasZone && !before.hasZone) ||
    after.pages > before.pages ||
    (after.total ?? 0) > (before.total ?? 0) ||
    after.chapters.length > before.chapters.length ||
    after.tags.length > before.tags.length ||
    after.authors.length > before.authors.length ||
    after.altTitles.length > before.altTitles.length ||
    Object.keys(after.externalIds).length > Object.keys(before.externalIds).length
  );
}

/** Nothing important is missing: no need to wait longer for the page. */
export function isSettled(analysis: PageAnalysis): boolean {
  const { kind, title, chapter, hasZone, total } = analysis;
  return kind === "chapter"
    ? title !== null && chapter !== null && hasZone
    : kind === "work" && title !== null && total !== null;
}
