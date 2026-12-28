import type { Library, Work } from "@/lib/model";
import { fold, titleKey } from "@/lib/text";

/** Punctuation does not count, unless the text has nothing else. */
const searchKey = (text: string): string => titleKey(text) || fold(text).trim();

export const byLastRead = (a: Work, b: Work): number =>
  (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0) || b.updatedAt - a.updatedAt;

export interface SearchItem {
  work: Work;
  text: string;
}

/** Works sorted by last read, with the text the search looks at. Build once per library. */
export function buildSearchIndex(library: Library): SearchItem[] {
  const sagas = new Map(library.sagas.map((saga) => [saga.id, saga.title]));
  return Object.values(library.works)
    .toSorted(byLastRead)
    .map((work) => ({
      work,
      text: [
        work.title,
        ...work.altTitles,
        ...(work.authors ?? []),
        (work.saga && sagas.get(work.saga.id)) ?? "",
      ]
        .map(searchKey)
        .join("\n"),
    }));
}

/** Without accents or case; an empty query finds nothing. */
export function searchWorks(index: readonly SearchItem[], query: string): Work[] {
  const wanted = searchKey(query);
  return wanted ? index.filter((item) => item.text.includes(wanted)).map((item) => item.work) : [];
}
