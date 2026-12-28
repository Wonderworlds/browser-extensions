import type { SearchItem } from "@/components/work-search";
import { progressLine, resumeLabel } from "@/components/work-text";
import {
  DEFAULT_SORT,
  type Filters,
  filterWorks,
  libraryOfTab,
  NO_FILTERS,
  sortWorks,
  type TabCount,
  tabsOf,
  validFilters,
} from "@/entrypoints/options/library-view";
import { ALL_TYPES, openTab } from "@/entrypoints/options/route";
import type { Library, Work } from "@/lib/model";
import type { Group } from "@/lib/progress";
import type { PanelView } from "@/lib/storage";

/** What a row displays. Only primitive values, so that unchanged rows are not rendered again. */
export interface RowView {
  id: string;
  title: string;
  sub: string;
  cover: string | null;
  /** What a click opens; null when no address is known. */
  resume: string | null;
}

export const rowOf = (work: Work): RowView => ({
  id: work.id,
  title: work.title,
  sub: progressLine(work),
  cover: work.cover,
  resume: resumeLabel(work),
});

export const siteNamesOf = (library: Library): Map<string, string> =>
  new Map(library.sites.map((site) => [site.id, site.name]));

/** Without any filter: what is read these days. The others are one filter away. */
const CURRENT: readonly Group[] = ["reading", "upToDate", "todo"];

export const defaultView = (listId: string): PanelView => ({
  listId,
  tab: ALL_TYPES,
  bySaga: false,
  favorites: false,
  groups: [],
  tags: [],
  excluded: [],
  anyTag: false,
});

/** The stored choices, without what does not exist in this list (any more). */
export function viewOf(stored: PanelView | null, listId: string, library: Library): PanelView {
  const view = stored?.listId === listId ? stored : defaultView(listId);
  const { tags, excluded } = validFilters(filtersOf(view), library);
  const tab = openTab(library, view.tab);
  const shown = typeTabs(library).some((type) => type.id === tab);
  return { ...view, tab: shown ? tab : ALL_TYPES, tags: [...tags], excluded: [...excluded] };
}

export const filtersOf = ({ favorites, groups, tags, excluded, anyTag }: PanelView): Filters => ({
  ...NO_FILTERS,
  favorites,
  groups,
  tags,
  excluded,
  anyTag,
});

export const countFilters = ({ favorites, groups, tags, excluded }: PanelView): number =>
  Number(favorites) + groups.length + tags.length + excluded.length;

/** Nothing is asked for: the works left aside are hidden. A tag excluded does not bring them back. */
export const hidesStates = ({ favorites, groups, tags }: PanelView): boolean =>
  !favorites && groups.length + tags.length === 0;

/** Types that have works; empty when there is nothing to choose. */
export function typeTabs(library: Library): TabCount[] {
  const tabs = tabsOf(library, Object.values(library.works)).filter(({ count }) => count > 0);
  return tabs.length > 2 ? tabs : [];
}

/** Works of the panel, last read first. A search looks at all the works of the type. */
export function worksOfPanel(
  library: Library,
  view: PanelView,
  query: string,
  index?: readonly SearchItem[],
): Work[] {
  const chosen = hidesStates(view) ? { ...filtersOf(view), groups: CURRENT } : filtersOf(view);
  const wanted = query.trim() ? { ...NO_FILTERS, query } : chosen;
  return sortWorks(filterWorks(libraryOfTab(library, view.tab), wanted, index), DEFAULT_SORT);
}
