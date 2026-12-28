import { buildSearchIndex, type SearchItem, searchWorks } from "@/components/work-search";
import { hostOf } from "@/entrypoints/toast/facts";
import type { Library, Work } from "@/lib/model";
import { countRead, GROUPS, type Group, groupOf, isUpToDate } from "@/lib/progress";

/** Filters, sorting and tag states of the library table. Pure functions. */

/** Special tag filter: works without any tag. Never a tag value, which has no space. */
export const NO_TAG = "no tag";
/** Order of the state filter. */
export const GROUP_ORDER = [
  "reading",
  "todo",
  "upToDate",
  "paused",
  "done",
] as const satisfies readonly Group[];
export const ALL = "all";

export interface Filters {
  query: string;
  group: Group | typeof ALL;
  siteId: string;
  /** Tag values: a work must have them all. */
  tags: readonly string[];
  favorites: boolean;
}
export const NO_FILTERS: Filters = {
  query: "",
  group: ALL,
  siteId: ALL,
  tags: [],
  favorites: false,
};

export const isGroup = (value: string): value is Group =>
  (GROUPS as readonly string[]).includes(value);

export const hasFilters = ({ query, group, siteId, tags, favorites }: Filters): boolean =>
  query.trim() !== "" || group !== ALL || siteId !== ALL || tags.length > 0 || favorites;

/** "No tag" excludes the others. */
export function toggleTag(tags: readonly string[], value: string): string[] {
  if (tags.includes(value)) {
    return tags.filter((tag) => tag !== value);
  }
  return value === NO_TAG ? [NO_TAG] : [...tags.filter((tag) => tag !== NO_TAG), value];
}

/** Forgets the filters whose tag or site no longer exists. */
export function validFilters(filters: Filters, library: Library): Filters {
  const known = new Set([NO_TAG, ...library.tags.map((tag) => tag.value)]);
  const siteExists = library.sites.some((site) => site.id === filters.siteId);
  return {
    ...filters,
    tags: filters.tags.filter((tag) => known.has(tag)),
    siteId: siteExists ? filters.siteId : ALL,
  };
}

const hasTags = (work: Work, tags: readonly string[]): boolean =>
  tags.every((tag) => (tag === NO_TAG ? work.tags.length === 0 : work.tags.includes(tag)));

/** `index` is built once per library, not at each key typed. */
export function filterWorks(
  library: Library,
  filters: Filters,
  index: readonly SearchItem[] = buildSearchIndex(library),
): Work[] {
  const works = filters.query.trim()
    ? searchWorks(index, filters.query)
    : Object.values(library.works);
  return works.filter(
    (work) =>
      (!filters.favorites || work.favorite) &&
      (filters.group === ALL || groupOf(work) === filters.group) &&
      (filters.siteId === ALL || work.sources.some((s) => s.siteId === filters.siteId)) &&
      hasTags(work, filters.tags),
  );
}

export type SortKey = "title" | "progress" | "rating" | "lastRead";
export interface Sort {
  by: SortKey;
  direction: "ascending" | "descending";
}
export const DEFAULT_SORT: Sort = { by: "lastRead", direction: "descending" };

/** Same column: reversed. Other column: its most useful direction. */
export function nextSort(sort: Sort, by: SortKey): Sort {
  if (sort.by === by) {
    return { by, direction: sort.direction === "ascending" ? "descending" : "ascending" };
  }
  return { by, direction: by === "title" ? "ascending" : "descending" };
}

/** Share of the chapters read, from 0 to 1; null when the length of the work is unknown. */
export function readShare(work: Work): number | null {
  if (work.state === "done" || isUpToDate(work)) {
    return 1;
  }
  return work.total ? Math.min(1, countRead(work) / work.total) : null;
}

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** null when unknown. */
const MEASURES: Record<Exclude<SortKey, "title">, (work: Work) => number | null> = {
  progress: readShare,
  rating: (work) => work.rating,
  lastRead: (work) => work.lastReadAt,
};

export function sortWorks(works: readonly Work[], { by, direction }: Sort): Work[] {
  const sign = direction === "ascending" ? 1 : -1;
  const byTitle = (a: Work, b: Work) => collator.compare(a.title, b.title);
  if (by === "title") {
    return works.toSorted((a, b) => sign * byTitle(a, b));
  }
  const measure = MEASURES[by];
  return works.toSorted((a, b) => {
    const x = measure(a);
    const y = measure(b);
    // Unknown values stay at the end in both directions.
    const order =
      x === null || y === null ? Number(x === null) - Number(y === null) : sign * (x - y);
    return order || byTitle(a, b);
  });
}

export interface TagCount {
  value: string;
  label: string;
  count: number;
}

export function countTags(library: Library): { tags: TagCount[]; untagged: number } {
  const counts = new Map<string, number>();
  let untagged = 0;
  for (const work of Object.values(library.works)) {
    untagged += work.tags.length === 0 ? 1 : 0;
    for (const tag of work.tags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  const tags = library.tags
    .map((tag) => ({ ...tag, count: counts.get(tag.value) ?? 0 }))
    .toSorted((a, b) => collator.compare(a.label, b.label));
  return { tags, untagged };
}

export type Checked = boolean | "indeterminate";

export interface TagState {
  checked: Checked;
  /** Works that have the tag, among the given ones. */
  count: number;
}

export function tagState(works: readonly Work[], value: string): TagState {
  const count = works.filter((work) => work.tags.includes(value)).length;
  if (count === 0) {
    return { checked: false, count };
  }
  return { checked: count === works.length ? true : "indeterminate", count };
}

/** Sites of a work, without duplicates; a site that is no longer followed is named by its host. */
export function sitesOf(work: Work, names: ReadonlyMap<string, string>): string[] {
  return [...new Set(work.sources.map((source) => names.get(source.siteId) ?? hostOf(source.url)))];
}

const DAY = 86_400_000;
const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0);

/** "Today", "Yesterday", "5 days ago", "2 months ago", in the browser's language. */
export function relativeDay(at: number, now: number, language: string): string {
  // Rounded: a day with a clock change does not last 24 hours.
  const days = Math.max(0, Math.round((midnight(now) - midnight(at)) / DAY));
  const format = new Intl.RelativeTimeFormat(language, { numeric: "auto" });
  const text =
    days < 30
      ? format.format(-days, "day")
      : days < 365
        ? format.format(-Math.round(days / 30), "month")
        : format.format(-Math.round(days / 365), "year");
  return text.charAt(0).toLocaleUpperCase(language) + text.slice(1);
}
