import type { Library, Saga, Work } from "@/lib/model";
import { groupOf, resumeTarget } from "@/lib/progress";
import { PAGE_SIZE } from "./library-view";

/** Works displayed together: those of a saga, or the others. */
export interface Section {
  /** null: works without a saga, or not grouped. */
  saga: Saga | null;
  works: readonly Work[];
  /** Works of the saga in the tab, whatever the filters. */
  total: number;
}
export type Page = readonly Section[];

const byVolume = (a: Work, b: Work) =>
  (a.saga?.volume ?? Number.MAX_VALUE) - (b.saga?.volume ?? Number.MAX_VALUE);

/** Works of each saga. As in the panel, a saga with a single known work is not one yet. */
function worksOfSagas(library: Library): Map<string, Work[]> {
  const known = new Set(library.sagas.map((saga) => saga.id));
  const works = Object.values(library.works).filter((work) => known.has(work.saga?.id ?? ""));
  const sagas = Map.groupBy(works, (work) => work.saga?.id ?? "");
  return new Map([...sagas].filter(([, { length }]) => length > 1));
}

/**
 * One section per saga, in the order of the first of its works, volume after volume; then the
 * other works, in their order. `library`: the one of the tab.
 */
export function sagaSections(works: readonly Work[], library: Library): Section[] {
  const all = worksOfSagas(library);
  const shown = Map.groupBy(works, (work) => (all.has(work.saga?.id ?? "") ? work.saga?.id : null));
  const sagas = new Map(library.sagas.map((saga) => [saga.id, saga]));
  return [...shown]
    .map(([id, own]): Section => {
      const saga = sagas.get(id ?? "") ?? null;
      return saga
        ? { saga, works: own.toSorted(byVolume), total: all.get(saga.id)?.length ?? own.length }
        : { saga: null, works: own, total: own.length };
    })
    .toSorted((a, b) => Number(a.saga === null) - Number(b.saga === null));
}

/** Pages of about `PAGE_SIZE` works, at least one. A saga is never cut, even a longer one. */
export function pagesOf(sections: readonly Section[]): Page[] {
  const pages: Section[][] = [[]];
  let room = PAGE_SIZE;
  const turn = () => {
    if (room < PAGE_SIZE) {
      pages.push([]);
      room = PAGE_SIZE;
    }
  };
  const put = (section: Section) => {
    pages.at(-1)?.push(section);
    room -= section.works.length;
  };
  for (const section of sections) {
    if (section.saga) {
      if (section.works.length > room) {
        turn();
      }
      put(section);
      continue;
    }
    for (let from = 0; from < section.works.length; ) {
      if (room <= 0) {
        turn();
      }
      const works = section.works.slice(from, from + room);
      from += works.length;
      put({ ...section, works });
    }
  }
  return pages;
}

export const worksOfPage = (page: Page): Work[] => page.flatMap((section) => section.works);

/** Work that a saga goes on with: the last one being read, else the next volume to read. */
export function sagaResume(works: readonly Work[]): Work | null {
  const usable = works.filter((work) => resumeTarget(work) !== null);
  const reading = usable
    .filter((work) => groupOf(work) === "reading")
    .toSorted((a, b) => (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0));
  return reading[0] ?? usable.toSorted(byVolume).find((work) => groupOf(work) === "todo") ?? null;
}
