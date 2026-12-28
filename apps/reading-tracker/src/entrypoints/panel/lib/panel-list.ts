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
import { typeOfSite } from "@/lib/work-types";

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
  siteTab: null,
  favorites: false,
  groups: [],
  tags: [],
  excluded: [],
  anyTag: false,
});

/** The site of the open page, when it is followed and gives a type that has works in this list. */
export function typedSite(
  library: Library,
  siteId: string | null,
): { siteId: string; tab: string } | null {
  const tab = typeOfSite(library, siteId);
  const enabled = library.sites.some((site) => site.id === siteId && site.enabled);
  const hasWorks = Object.values(library.works).some((work) => work.typeId === tab);
  return siteId !== null && tab !== null && enabled && hasWorks ? { siteId, tab } : null;
}

/** Chooses a type: only for the open site when it has its own, for the other pages otherwise. */
export const chooseTab = (
  library: Library,
  siteId: string | null,
  tab: string,
): Partial<PanelView> => {
  const site = typedSite(library, siteId);
  return site ? { siteTab: { siteId: site.siteId, tab } } : { tab };
};

/**
 * The stored choices, without what does not exist in this list (any more). `chosen`: the type
 * displayed, the one of the open site unless the user took another one there.
 */
export function viewOf(
  stored: PanelView | null,
  listId: string,
  library: Library,
  siteId: string | null = null,
): { view: PanelView; chosen: string } {
  const view = stored?.listId === listId ? stored : defaultView(listId);
  const { tags, excluded } = validFilters(filtersOf(view), library);
  const site = typedSite(library, siteId);
  const own = site && (view.siteTab?.siteId === site.siteId ? view.siteTab : site);
  return {
    view: { ...view, tags: [...tags], excluded: [...excluded] },
    chosen: openTab(library, (own ?? view).tab),
  };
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
  tab: string,
  query: string,
  index?: readonly SearchItem[],
): Work[] {
  const chosen = hidesStates(view) ? { ...filtersOf(view), groups: CURRENT } : filtersOf(view);
  const wanted = query.trim() ? { ...NO_FILTERS, query } : chosen;
  return sortWorks(filterWorks(libraryOfTab(library, tab), wanted, index), DEFAULT_SORT);
}
