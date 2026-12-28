import type { Library, Work } from "@/lib/model";
import { groupOf, resumeTarget } from "@/lib/progress";
import type { GroupBy } from "@/lib/storage";
import { fold } from "@/lib/text";
import { DEFAULT_SORT, PAGE_SIZE, sortWorks } from "./library-view";

/** Works displayed together: those of a saga or of an author, or the others. */
export interface Section {
  /** "" for the others, and when the works are not grouped. */
  key: string;
  /** Name of the saga or of the author; null: the others. */
  title: string | null;
  works: readonly Work[];
  /** Works of the section in the tab, whatever the filters. */
  total: number;
}
export type Page = readonly Section[];

interface GroupName {
  key: string;
  title: string;
}

const byVolume = (a: Work, b: Work) =>
  (a.saga?.volume ?? Number.MAX_VALUE) - (b.saga?.volume ?? Number.MAX_VALUE);

/** Groups of a work: it has one saga at most, but may have several authors. */
function namerOf({ sagas }: Library, by: GroupBy): (work: Work) => GroupName[] {
  if (by === "author") {
    return (work) => {
      const names = (work.authors ?? []).map((title) => ({ key: fold(title), title }));
      return [...new Map(names.map((name) => [name.key, name])).values()];
    };
  }
  const titles = new Map(sagas.map(({ id, title }) => [id, title]));
  return ({ saga }) => {
    const title = by === "saga" && saga ? titles.get(saga.id) : undefined;
    return saga && title !== undefined ? [{ key: saga.id, title }] : [];
  };
}

/** Number of works of each group. As in the panel, a single known work does not make one. */
function sizesOf(library: Library, namesOf: (work: Work) => GroupName[]): Map<string, number> {
  const sizes = new Map<string, number>();
  for (const { key } of Object.values(library.works).flatMap(namesOf)) {
    sizes.set(key, (sizes.get(key) ?? 0) + 1);
  }
  return new Map([...sizes].filter(([, size]) => size > 1));
}

export const countGroups = (library: Library, by: GroupBy): number =>
  sizesOf(library, namerOf(library, by)).size;

/**
 * One section per saga or per author, in the order of the first of its works; then the other works,
 * in their order. Inside, a saga goes volume after volume, an author by last reading. A work with
 * several authors is in the section of each one. `library`: the one of the tab.
 */
export function sectionsOf(works: readonly Work[], library: Library, by: GroupBy): Section[] {
  const namesOf = namerOf(library, by);
  const sizes = sizesOf(library, namesOf);
  const groups = new Map<string, { title: string; works: Work[] }>();
  const others: Work[] = [];
  for (const work of works) {
    const names = namesOf(work).filter(({ key }) => sizes.has(key));
    if (names.length === 0) {
      others.push(work);
    }
    for (const { key, title } of names) {
      const group = groups.get(key) ?? { title, works: [] };
      group.works.push(work);
      groups.set(key, group);
    }
  }
  const inOrder = (own: Work[]) =>
    by === "author" ? sortWorks(own, DEFAULT_SORT) : own.toSorted(byVolume);
  return [
    ...[...groups].map(([key, group]) => ({
      key,
      title: group.title,
      works: inOrder(group.works),
      total: sizes.get(key) ?? group.works.length,
    })),
    ...(others.length > 0 ? [{ key: "", title: null, works: others, total: others.length }] : []),
  ];
}

/** Pages of about `PAGE_SIZE` works, at least one. A group is never cut, even a longer one. */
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
    if (section.title !== null) {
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

/** Works of a page, each of them once. */
export const worksOfPage = (page: Page): Work[] => [
  ...new Set(page.flatMap((section) => section.works)),
];

/** Works before a page, then the ones that it adds: a work of several sections counts once. */
export function rangeOf(pages: readonly Page[], page: number): { start: number; count: number } {
  const before = new Set(pages.slice(0, page).flatMap(worksOfPage));
  const count = worksOfPage(pages[page] ?? []).filter((work) => !before.has(work)).length;
  return { start: before.size, count };
}

/** An open work, and the section it is open in: it may be in several. */
export interface Place {
  id: string;
  key: string;
}

/** Page and section of a work: the section wanted, or else the first one that has it. */
export function findPlace(
  pages: readonly Page[],
  wanted: { id: string; key: string | null } | null,
): (Place & { page: number }) | null {
  const places = pages.flatMap((sections, page) =>
    sections
      .filter(({ works }) => works.some((work) => work.id === wanted?.id))
      .map(({ key }) => ({ id: wanted?.id ?? "", key, page })),
  );
  return places.find((place) => place.key === wanted?.key) ?? places[0] ?? null;
}

/** Work that a section goes on with: the last one being read, else the next one to read. */
export function sectionResume(works: readonly Work[]): Work | null {
  const usable = works.filter((work) => resumeTarget(work) !== null);
  const reading = usable
    .filter((work) => groupOf(work) === "reading")
    .toSorted((a, b) => (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0));
  return reading[0] ?? usable.find((work) => groupOf(work) === "todo") ?? null;
}
