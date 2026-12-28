import { Button } from "@repo/ui/components/button";
import { Input } from "@repo/ui/components/input";
import { cn } from "@repo/ui/lib/utils";
import { SearchIcon } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { buildSearchIndex } from "@/components/work-search";
import { plural, t } from "@/lib/i18n";
import type { Library, Work } from "@/lib/model";
import { knownType } from "@/lib/work-types";
import { CardFilters } from "./CardFilters";
import { FilterChips } from "./FilterChips";
import { GroupMenu } from "./GroupMenu";
import { LayoutControls } from "./LayoutControls";
import {
  countTags,
  DEFAULT_SORT,
  type Filters,
  filterWorks,
  hasFilters,
  keepOrder,
  libraryOfTab,
  NO_FILTERS,
  renameFilterTag,
  type Sort,
  sortWorks,
  tabsOf,
  validFilters,
} from "./library-view";
import { VersionsContext } from "./list-context";
import { ManageTags } from "./ManageTags";
import { Pager } from "./Pager";
import { ALL_TYPES, hrefOf, UNTYPED } from "./route";
import { SelectionBar } from "./SelectionBar";
import { OtherTabs } from "./TypeTabs";
import { useColumnsThatFit, useLibraryView } from "./use-library-view";
import { useSections, type WantedOpen } from "./use-sections";
import { WorkCards } from "./WorkCards";
import { WorksTable } from "./WorksTable";
import { WorkTags } from "./WorkTags";
import { type Place, rangeOf } from "./work-sections";

function countTitle(shown: number, all: number, filtered: boolean): string {
  if (filtered) {
    return t("optWorksFiltered", [String(shown), String(all)]);
  }
  return plural(all, t("optWorksOne", String(all)), t("optWorksMany", String(all)));
}

/** The tab that shows this work: the current one when it holds all the types. */
const tabOf = (library: Library, work: Work, current: string): string =>
  current === ALL_TYPES ? current : (knownType(library.types, work.typeId) ?? UNTYPED);

export function LibraryPage({
  library: list,
  tab,
  managingTags,
}: {
  library: Library;
  /** Type of the works displayed (route.ts). */
  tab: string;
  managingTags: boolean;
}) {
  const [view, changeView] = useLibraryView();
  const cards = view.layout === "cards";
  const { ref: cardsRef, most } = useColumnsThatFit();
  const [wanted, setWanted] = useState<Filters>(NO_FILTERS);
  const [sort, setSort] = useState<Sort>(DEFAULT_SORT);
  const [wantedPage, setPage] = useState(0);
  const [wantedOpen, setOpen] = useState<WantedOpen>(null);
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set());
  /** Works whose tags are edited in the side pane. */
  const [tagged, setTagged] = useState<readonly string[] | null>(null);

  /** Version to expand once its tab is displayed, then the one to bring into sight. */
  const [nextId, setNextId] = useState<string | null>(null);
  const [arrived, setArrived] = useState<string | null>(null);

  const showSection = (section: "library" | "tags") => {
    location.hash = hrefOf(section, tab);
  };
  /** Only the works of the tab. The search, the filters and the sort stay from one to another. */
  const library = useMemo(() => libraryOfTab(list, tab), [list, tab]);
  const filters = useMemo(() => validFilters(wanted, list), [wanted, list]);
  // Typing stays fluid: the table follows when it can.
  const applied = useDeferredValue(filters);
  const index = useMemo(() => buildSearchIndex(library), [library]);
  const matching = useMemo(
    () => sortWorks(filterWorks(library, applied, index), sort),
    [library, applied, index, sort],
  );
  const { held, hold, release } = useHeldOrder(wantedOpen !== null);
  const works = useMemo(
    () => (held ? keepOrder(library, held) : matching),
    [held, library, matching],
  );
  const { groupBy } = view;
  const { pages, page, place, folded, onFold, allFolded, onFoldAll, unfoldAll } = useSections(
    works,
    library,
    groupBy,
    wantedPage,
    [wantedOpen, setOpen],
  );
  const tags = useMemo(() => countTags(list), [list]);

  // Only what matches can be changed: a hidden work never is by surprise.
  const selected = useMemo(
    () => works.filter((work) => selection.has(work.id)).map((work) => work.id),
    [works, selection],
  );
  const all = Object.keys(library.works).length;

  const restart = () => {
    setPage(0);
    setOpen(null);
    release();
  };
  const [shownTab, setShownTab] = useState(tab);
  if (shownTab !== tab) {
    setShownTab(tab);
    setSelection(new Set());
    restart();
    setOpen(nextId === null ? null : { id: nextId, key: null });
    setNextId(null);
  }
  const changeFilters = (next: Filters) => {
    setWanted(next);
    restart();
  };
  const clear = () => changeFilters(NO_FILTERS);
  const open = (place: Place | null) => {
    hold(works);
    setPage(page);
    setOpen(place);
    setArrived(null);
  };
  /** Another version of the expanded work, which the tab or the filters may hide. */
  const openVersion = (version: Work) => {
    const target = tabOf(list, version, tab);
    if (!filterWorks(list, filters).some((work) => work.id === version.id)) {
      setWanted(NO_FILTERS);
    }
    setArrived(version.id);
    if (target !== tab) {
      setNextId(version.id);
      location.hash = hrefOf("library", target);
      return;
    }
    release();
    setOpen({ id: version.id, key: null });
  };

  const showView = (change: Parameters<typeof changeView>[0]) => {
    changeView(change);
    if (change.layout !== undefined || change.groupBy !== undefined) {
      setPage(0); // The pages do not hold the same works any more.
    }
  };
  const head = {
    library,
    index,
    filters,
    onFilter: changeFilters,
    sort,
    onSort: (next: Sort) => {
      setSort(next);
      restart();
    },
    onManageTags: () => {
      setTagged(null);
      showSection("tags");
    },
  };

  const content = {
    page: pages[page] ?? [],
    pageNumber: page,
    groupBy,
    folded,
    onFold,
    showType: tab === ALL_TYPES,
    openAt: place,
    onOpen: open,
    selected,
    onSelect: setSelection,
  };

  if (Object.keys(list.works).length === 0) {
    return <EmptyLibrary />;
  }
  return (
    // As high as the window, under the navigation: the headers and the pages stay in sight.
    <main className="flex h-[calc(100svh-53px)] min-h-120 max-md:flex-col">
      {cards && <CardFilters {...head} view={view} onView={showView} />}
      <div className={cn("flex min-h-0 min-w-0 flex-1 flex-col px-6", !cards && "md:px-10")}>
        <div className="flex flex-col gap-2.5 pt-4 pb-3">
          <div className="flex flex-wrap items-center gap-3.5">
            <h1 aria-live="polite" className="font-semibold text-xl">
              {countTitle(works.length, all, hasFilters(filters))}
            </h1>
            <SearchField
              query={filters.query}
              onChange={(query) => changeFilters({ ...filters, query })}
            />
            {!cards && <p className="text-muted-foreground text-sm">{t("optHeadHint")}</p>}
            {cards && hasFilters(filters) && (
              <Button variant="ghost" size="sm" onClick={clear}>
                {t("optClear")}
              </Button>
            )}
            <LayoutControls
              view={view}
              columns={Math.min(view.columns, most)}
              most={most}
              onView={showView}
            >
              <GroupMenu
                library={library}
                value={groupBy}
                onChange={(value) => {
                  unfoldAll();
                  showView({ groupBy: value });
                }}
                allFolded={allFolded}
                onFoldAll={onFoldAll}
              />
            </LayoutControls>
          </div>
          {!cards && (
            <FilterChips
              filters={filters}
              library={library}
              onChange={changeFilters}
              onClear={clear}
            />
          )}
          {selected.length > 0 && (
            <SelectionBar
              library={list}
              ids={selected}
              total={works.length}
              onSelectAll={() => setSelection(new Set(works.map((work) => work.id)))}
              onEditTags={() => {
                if (managingTags) {
                  showSection("library");
                }
                setTagged(selected);
              }}
              onClear={() => setSelection(new Set())}
            />
          )}
        </div>
        <VersionsContext value={{ library: list, open: openVersion, arrived }}>
          {cards ? (
            <WorkCards
              {...content}
              ref={cardsRef}
              library={library}
              columns={Math.min(view.columns, most)}
            />
          ) : (
            <WorksTable {...head} {...content} total={works.length} />
          )}
        </VersionsContext>
        {works.length === 0 && (
          <NothingHere list={list} tab={tab} filters={applied} empty={all === 0} onClear={clear} />
        )}
        <div className="mt-auto">
          <Pager
            page={page}
            last={pages.length - 1}
            {...rangeOf(pages, page)}
            total={works.length}
            onPage={(next) => {
              setPage(next);
              setOpen(null);
            }}
          />
        </div>
      </div>
      {tagged ? (
        <WorkTags
          key={tagged.join(" ")}
          ids={tagged}
          library={list}
          tags={tags}
          onClose={() => setTagged(null)}
        />
      ) : (
        managingTags && (
          <ManageTags
            library={list}
            tags={tags}
            onClose={() => showSection("library")}
            onRenamed={(from, to) => setWanted((current) => renameFilterTag(current, from, to))}
          />
        )
      )}
    </main>
  );
}

/**
 * Once a row was expanded, the works keep their order: what is changed in a row must not move it
 * away, nor the ones the user is about to click. Until another sort or filter, or until the user
 * comes back to the page, where works may have been read meanwhile.
 */
function useHeldOrder(editing: boolean) {
  const [held, setHeld] = useState<readonly string[] | null>(null);
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden && !editing) {
        setHeld(null);
      }
    };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [editing]);
  return {
    held,
    hold: (works: readonly Work[]) => setHeld((order) => order ?? works.map((work) => work.id)),
    release: () => setHeld(null),
  };
}

function NothingHere({
  list,
  tab,
  filters,
  empty,
  onClear,
}: {
  list: Library;
  tab: string;
  filters: Filters;
  /** No work has this type, whatever the filters. */
  empty: boolean;
  onClear: () => void;
}) {
  const others = useMemo(
    () =>
      hasFilters(filters)
        ? tabsOf(list, filterWorks(list, filters)).filter((other) => other.id !== tab)
        : [],
    [list, tab, filters],
  );
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center text-muted-foreground text-sm">
      <p role="status">{t(empty ? "typeEmpty" : "optNoMatch")}</p>
      {empty && <p className="max-w-md">{t("typeEmptyText")}</p>}
      <OtherTabs tabs={others} />
      {hasFilters(filters) && (
        <Button variant="outline" size="sm" onClick={onClear}>
          {t("optClear")}
        </Button>
      )}
    </div>
  );
}

function SearchField({ query, onChange }: { query: string; onChange: (query: string) => void }) {
  return (
    <div className="relative w-full sm:w-72">
      <SearchIcon
        aria-hidden="true"
        className="absolute top-2.5 left-3 size-4 text-muted-foreground"
      />
      <Input
        type="search"
        aria-label={t("optSearch")}
        placeholder={t("optSearchHint")}
        className="pl-9 text-sm"
        value={query}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

function EmptyLibrary() {
  return (
    <main className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="font-semibold text-xl">{t("optEmpty")}</h1>
      <p className="text-muted-foreground text-sm">{t("optEmptyText")}</p>
      <Button asChild variant="outline">
        <a href="#settings">{t("optEmptyImport")}</a>
      </Button>
    </main>
  );
}
