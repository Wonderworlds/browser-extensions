import { buildSearchIndex, type SearchItem, searchWorks } from "@/components/work-search";
import { hostOf } from "@/entrypoints/toast/facts";
import { type Library, MAX_AUTHORS, MAX_RATING, type Tag, type Work } from "@/lib/model";
import { countRead, type Group, groupOf, isUpToDate } from "@/lib/progress";
import { fold } from "@/lib/text";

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

/** Ranges offered by the filter on the rating, both ends included; `none`: not rated. */
export const RATING_RANGES = {
  top: [4.5, MAX_RATING],
  high: [4, MAX_RATING],
  good: [3, MAX_RATING],
  low: [0.5, 2.5],
  none: null,
} as const satisfies Record<string, readonly [min: number, max: number] | null>;
export type RatingRange = keyof typeof RATING_RANGES;
export const RATING_ORDER = [
  "top",
  "high",
  "good",
  "low",
  "none",
] as const satisfies readonly RatingRange[];

export interface Filters {
  query: string;
  /** Empty: all of them, as for the sites. */
  groups: readonly Group[];
  siteIds: readonly string[];
  /** Tag values that a work must have. */
  tags: readonly string[];
  /** Tag values that a work must not have. */
  excluded: readonly string[];
  /** One of the tags is enough, instead of all of them. */
  anyTag: boolean;
  rating: RatingRange | null;
  favorites: boolean;
}
export const NO_FILTERS: Filters = {
  query: "",
  groups: [],
  siteIds: [],
  tags: [],
  excluded: [],
  anyTag: false,
  rating: null,
  favorites: false,
};

/** Filters with several choices, each with its number of works. */
export type Facet = "groups" | "siteIds" | "tags" | "rating";

export const hasFilters = (filters: Filters): boolean =>
  filters.query.trim() !== "" ||
  filters.rating !== null ||
  filters.favorites ||
  [filters.groups, filters.siteIds, filters.tags, filters.excluded].some((all) => all.length > 0);

export const toggle = <T>(values: readonly T[], value: T): T[] =>
  values.includes(value) ? values.filter((other) => other !== value) : [...values, value];

export type TagChoice = "included" | "excluded" | null;

export const tagChoice = (
  { tags, excluded }: Pick<Filters, "tags" | "excluded">,
  value: string,
): TagChoice => (tags.includes(value) ? "included" : excluded.includes(value) ? "excluded" : null);

/** No work has "no tag" and a tag: when all are required, they exclude each other. */
function includeTag({ tags, anyTag }: Filters, value: string): string[] {
  if (anyTag) {
    return [...tags, value];
  }
  return value === NO_TAG ? [NO_TAG] : [...tags.filter((tag) => tag !== NO_TAG), value];
}

/** One click includes a tag, a second one excludes it, a third one forgets it. */
export function cycleTag(filters: Filters, value: string): Filters {
  const tags = filters.tags.filter((tag) => tag !== value);
  const excluded = filters.excluded.filter((tag) => tag !== value);
  switch (tagChoice(filters, value)) {
    case "included":
      return { ...filters, tags, excluded: [...excluded, value] };
    case "excluded":
      return { ...filters, excluded };
    default:
      return { ...filters, tags: includeTag(filters, value) };
  }
}

/** Follows a tag that was renamed, or merged with another one. */
export function renameFilterTag(filters: Filters, from: string, to: string): Filters {
  const rename = (values: readonly string[]) => [
    ...new Set(values.map((tag) => (tag === from ? to : tag))),
  ];
  const tags = rename(filters.tags);
  return {
    ...filters,
    tags,
    excluded: rename(filters.excluded).filter((tag) => !tags.includes(tag)),
  };
}

/** Changes how the tags are combined, without asking for the impossible. */
export function combineTags(filters: Filters, anyTag: boolean): Filters {
  const tags =
    !anyTag && filters.tags.length > 1
      ? filters.tags.filter((tag) => tag !== NO_TAG)
      : filters.tags;
  return { ...filters, tags, anyTag };
}

/** Forgets the filters whose tag or site no longer exists. */
export function validFilters(filters: Filters, library: Library): Filters {
  const tags = new Set([NO_TAG, ...library.tags.map((tag) => tag.value)]);
  const sites = new Set(library.sites.map((site) => site.id));
  return {
    ...filters,
    tags: filters.tags.filter((tag) => tags.has(tag)),
    excluded: filters.excluded.filter((tag) => tags.has(tag)),
    siteIds: filters.siteIds.filter((site) => sites.has(site)),
  };
}

function inRange(rating: number | null, range: RatingRange): boolean {
  const limits = RATING_RANGES[range];
  if (limits === null || rating === null) {
    return limits === null && rating === null;
  }
  return rating >= limits[0] && rating <= limits[1];
}

/** Choices of a filter that a work belongs to. */
const VALUES: Record<Facet, (work: Work) => readonly string[]> = {
  groups: (work) => [groupOf(work)],
  siteIds: (work) => [...new Set(work.sources.map((source) => source.siteId))],
  tags: (work) => (work.tags.length > 0 ? work.tags : [NO_TAG]),
  rating: (work) => RATING_ORDER.filter((range) => inRange(work.rating, range)),
};

const hasOne = (chosen: readonly string[], values: readonly string[]): boolean =>
  chosen.length === 0 || chosen.some((value) => values.includes(value));

const PASSES: Record<Facet, (work: Work, filters: Filters) => boolean> = {
  groups: (work, { groups }) => hasOne(groups, VALUES.groups(work)),
  siteIds: (work, { siteIds }) => hasOne(siteIds, VALUES.siteIds(work)),
  tags: (work, { tags, excluded, anyTag }) => {
    const values = VALUES.tags(work);
    if (excluded.some((tag) => values.includes(tag))) {
      return false;
    }
    return anyTag ? hasOne(tags, values) : tags.every((tag) => values.includes(tag));
  },
  rating: (work, { rating }) => rating === null || inRange(work.rating, rating),
};
const FACETS = ["groups", "siteIds", "tags", "rating"] as const satisfies readonly Facet[];

/** `index` is built once per library, not at each key typed. `except`: a filter left out. */
export function filterWorks(
  library: Library,
  filters: Filters,
  index: readonly SearchItem[] = buildSearchIndex(library),
  except?: Facet,
): Work[] {
  const works = filters.query.trim()
    ? searchWorks(index, filters.query)
    : Object.values(library.works);
  const facets = FACETS.filter((facet) => facet !== except);
  return works.filter(
    (work) =>
      (!filters.favorites || work.favorite) &&
      facets.every((facet) => PASSES[facet](work, filters)),
  );
}

/** Works behind each choice of a filter, given the other filters. */
export function countChoices(
  library: Library,
  filters: Filters,
  facet: Exclude<Facet, "tags">,
  index?: readonly SearchItem[],
): ReadonlyMap<string, number> {
  return countValues(filterWorks(library, filters, index, facet), facet);
}

function countValues(works: readonly Work[], facet: Facet): Map<string, number> {
  const counts = new Map<string, number>();
  for (const value of works.flatMap(VALUES[facet])) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

/** Works that each tag leaves once included; for an excluded tag, the ones that it hides. */
export function countTagChoices(
  library: Library,
  filters: Filters,
  index?: readonly SearchItem[],
): ReadonlyMap<string, number> {
  const count = (over: Partial<Filters>) =>
    countValues(filterWorks(library, { ...filters, ...over }, index), "tags");
  const counts = count(filters.anyTag ? { tags: [] } : {});
  for (const tag of filters.excluded) {
    const others = filters.excluded.filter((other) => other !== tag);
    counts.set(tag, count({ excluded: others }).get(tag) ?? 0);
  }
  return counts;
}

export type SortKey = "title" | "state" | "progress" | "rating" | "lastRead";
export interface Sort {
  by: SortKey;
  direction: "ascending" | "descending";
}
export const DEFAULT_SORT: Sort = { by: "lastRead", direction: "descending" };

/** Share of the chapters read, from 0 to 1; null when the length of the work is unknown. */
export function readShare(work: Work): number | null {
  if (work.state === "done" || isUpToDate(work)) {
    return 1;
  }
  return work.total ? Math.min(1, countRead(work) / work.total) : null;
}

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** From not started to finished. */
const STATE_RANK: readonly Group[] = ["todo", "reading", "upToDate", "paused", "done"];

/** null when unknown. */
const MEASURES: Record<Exclude<SortKey, "title">, (work: Work) => number | null> = {
  state: (work) => STATE_RANK.indexOf(groupOf(work)),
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

export const sortTags = (tags: readonly Tag[]): Tag[] =>
  tags.toSorted((a, b) => collator.compare(a.label, b.label));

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
  const tags = sortTags(library.tags).map((tag) => ({ ...tag, count: counts.get(tag.value) ?? 0 }));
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

export const PAGE_SIZE = 25;

export const lastPage = (count: number): number => Math.max(0, Math.ceil(count / PAGE_SIZE) - 1);

/** Pages to offer, from 0: the ends and the ones around; null where some are left out. */
export function pageItems(page: number, last: number): (number | null)[] {
  const near = [0, page - 1, page, page + 1, last].filter((n) => n >= 0 && n <= last);
  const items: (number | null)[] = [];
  let previous = -1;
  for (const n of [...new Set(near)].toSorted((a, b) => a - b)) {
    if (n - previous === 2) {
      items.push(n - 1); // Not worth an ellipsis.
    } else if (n - previous > 2) {
      items.push(null);
    }
    items.push(n);
    previous = n;
  }
  return items;
}

/** Works in an order chosen before: a row being edited stays where it is. */
export const keepOrder = (library: Library, order: readonly string[]): Work[] =>
  order.flatMap((id) => library.works[id] ?? []);

/** "Mara Voss, Rui Senda": names separated by commas. */
export function parseAuthors(text: string): string[] {
  const names = text
    .split(",")
    .map((name) => name.replace(/\s+/g, " ").trim().slice(0, 100))
    .filter(Boolean);
  const keys = names.map(fold);
  return names.filter((_, at) => keys.indexOf(keys[at] ?? "") === at).slice(0, MAX_AUTHORS);
}
