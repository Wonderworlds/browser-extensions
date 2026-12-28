import type { Command } from "../commands";
import type { KnownChapter, Library, PageAnalysis, Source, Work } from "../model";
import type { TabState } from "../tab-state";
import { fold } from "../text";

/** What a page says about its work, turned into sources and commands. Pure functions. */

/** Identifies the work of the page on its site, null when the page is not about a work. */
export function keyOf(analysis: PageAnalysis): string | null {
  if (analysis.kind === "other") {
    return null;
  }
  return analysis.key ?? new URL(analysis.workUrl ?? analysis.url).pathname.slice(0, 1_000);
}

export interface Tracked {
  work: Work;
  source: Source;
}

export function findTracked(library: Library, siteId: string, key: string): Tracked | null {
  for (const work of Object.values(library.works)) {
    const source = work.sources.find((item) => item.siteId === siteId && item.key === key);
    if (source) {
      return { work, source };
    }
  }
  return null;
}

/** Address without its last number: the page, on the sites with one address per page. */
const withoutPage = (url: string) =>
  url.replace(/[/?&_-](?:p(?:age)?[=_-]?)?\d+(?:\.html?)?\/?$/, "");

const isOtherPage = (url: string, known: string) =>
  url !== known && [known, withoutPage(known)].includes(withoutPage(url));

/** Chapters whose address is known by the page, with its own one, sorted. */
function chaptersOf(analysis: PageAnalysis, known: readonly KnownChapter[] = []): KnownChapter[] {
  const isKept = ({ n, url }: KnownChapter) =>
    !known.some((item) => item.n === n && isOtherPage(url, item.url));
  const byNumber = new Map(analysis.chapters.filter(isKept).map((item) => [item.n, item]));
  const { chapter } = analysis;
  // Some sites have one address per page: the first one seen is kept.
  const named =
    chapter === null || byNumber.has(chapter) || known.some((item) => item.n === chapter);
  if (analysis.kind === "chapter" && !named) {
    byNumber.set(chapter, { n: chapter, url: analysis.url });
  }
  return [...byNumber.values()].sort((a, b) => a.n - b.n);
}

const cleanTitles = (titles: readonly (string | null)[]): string[] => [
  ...new Set(titles.map((title) => title?.trim() ?? "").filter(Boolean)),
];

export function newSource(
  analysis: PageAnalysis,
  siteId: string,
  key: string,
  offset: number,
): Omit<Source, "lastReadAt"> {
  return {
    siteId,
    key,
    url: analysis.workUrl ?? analysis.url,
    title: analysis.title ?? "",
    total: analysis.total,
    complete: analysis.complete ?? false,
    chapters: chaptersOf(analysis),
    offset,
  };
}

export const learn = (
  id: string,
  source: Pick<Source, "siteId" | "key" | "chapters">,
  analysis: PageAnalysis,
): Command => ({
  type: "learnSource",
  id,
  siteId: source.siteId,
  key: source.key,
  total: analysis.total,
  complete: analysis.complete,
  chapters: chaptersOf(analysis, source.chapters),
  externalIds: analysis.externalIds,
  altTitles: cleanTitles(analysis.altTitles),
  authors: analysis.authors,
  cover: analysis.cover,
});

export function linkCommands(
  workId: string,
  analysis: PageAnalysis,
  siteId: string,
  key: string,
  offset = 0,
): Command[] {
  const source = newSource(analysis, siteId, key, offset);
  const altTitle = analysis.title?.trim();
  return [
    { type: "linkSource", id: workId, source, ...(altTitle ? { altTitle } : {}) },
    learn(workId, source, analysis),
  ];
}

/** A new work, from the page and the corrections of the user. */
export function followCommands(
  analysis: PageAnalysis,
  given: {
    id: string;
    siteId: string;
    key: string;
    title: string;
    cover: string | null;
    chapter: number | null;
    total: number | null;
    previousRead: boolean;
    tags?: string[] | undefined;
    typeId: string | null;
    /** The work is another version of this one. */
    versionOf?: string | undefined;
  },
  tab: Pick<TabState, "page" | "pages">,
  now: number,
): Command[] {
  const { id, siteId, key, title, cover, chapter, total } = given;
  const add: Command = {
    type: "addWorks",
    works: [
      {
        id,
        title,
        cover,
        total,
        state: chapter === null ? "todo" : "reading",
        altTitles: cleanTitles([analysis.title, ...analysis.altTitles])
          .filter((other) => fold(other) !== fold(title))
          .slice(0, 100),
        authors: analysis.authors.length > 0 ? analysis.authors : null,
        readThrough: given.previousRead && chapter ? Math.ceil(chapter) - 1 : 0,
        externalIds: analysis.externalIds,
        tags: given.tags ?? [],
        typeId: given.typeId,
        versionOf: given.versionOf,
        sources: [
          {
            ...newSource({ ...analysis, chapter }, siteId, key, 0),
            lastReadAt: chapter === null ? null : now,
          },
        ],
      },
    ],
  };
  if (chapter === null) {
    return [add];
  }
  const { page, pages } = tab;
  const ratio = pages > 0 ? Math.min(1, page / pages) : 0;
  const position = { chapter, page, pages, ratio, url: analysis.url, siteId };
  return [add, { type: "setPosition", id, position }];
}
