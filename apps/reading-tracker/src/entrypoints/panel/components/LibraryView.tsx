import { Button } from "@repo/ui/components/button";
import { Input } from "@repo/ui/components/input";
import { cn } from "@repo/ui/lib/utils";
import { ListFilterIcon, PlusIcon, SearchIcon } from "lucide-react";
import { useCallback, useDeferredValue, useMemo, useState } from "react";
import { buildSearchIndex } from "@/components/work-search";
import { libraryOfTab } from "@/entrypoints/options/library-view";
import { ALL_TYPES } from "@/entrypoints/options/route";
import { sagaSections } from "@/entrypoints/options/saga-sections";
import { t } from "@/lib/i18n";
import type { Library, Work } from "@/lib/model";
import type { PanelView } from "@/lib/storage";
import type { TabState } from "@/lib/tab-state";
import { countFilters, defaultView, rowOf, typeTabs, worksOfPanel } from "../lib/panel-list";
import { usePanel } from "../lib/use-panel";
import { usePanelView } from "../lib/use-panel-view";
import { CurrentCard } from "./CurrentCard";
import { PageLine } from "./PageLine";
import { PanelFilters } from "./PanelFilters";
import { WorkRow } from "./WorkRow";

/** The work being read, then the others: by type, filtered, last read first. */
export function LibraryView({ library, tab }: { library: Library; tab: TabState }) {
  const { actions, go, listId } = usePanel();
  const [view, change] = usePanelView(listId, library);
  const [filtering, setFiltering] = useState(false);
  const [text, setText] = useState("");
  const query = useDeferredValue(text.trim());
  const current = tab.workId === null ? undefined : library.works[tab.workId];
  const shown = useMemo(() => libraryOfTab(library, view.tab), [library, view.tab]);
  const index = useMemo(() => buildSearchIndex(shown), [shown]);
  const works = useMemo(
    () => worksOfPanel(library, view, query, index),
    [library, view, query, index],
  );
  const count = countFilters(view);

  if (Object.keys(library.works).length === 0) {
    return (
      <>
        <PageLine library={library} tab={tab} />
        <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
          <h2 className="font-semibold text-base">{t("panelEmpty")}</h2>
          <p className="text-muted-foreground text-sm">{t("panelEmptyHow")}</p>
          <Button variant="outline" onClick={() => go({ kind: "add", tab: "work" })}>
            <PlusIcon />
            {t("panelAdd")}
          </Button>
        </div>
      </>
    );
  }
  return (
    <>
      <PageLine library={library} tab={tab} />
      {current && <CurrentCard work={current} tab={tab} />}
      <TypeChoice library={library} chosen={view.tab} onChoose={(id) => change({ tab: id })} />
      <div className="flex shrink-0 gap-2 px-4 py-3">
        <div className="relative min-w-0 flex-1">
          <SearchIcon
            aria-hidden="true"
            className="absolute top-2.5 left-3 size-4 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label={t("panelSearch")}
            placeholder={t("panelSearchShort")}
            className="pl-9 text-sm"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
        <Button
          variant="outline"
          aria-expanded={filtering}
          className={cn("aria-expanded:bg-accent", count > 0 && "border-rating")}
          onClick={() => setFiltering(!filtering)}
        >
          <ListFilterIcon />
          {t("optFiltersTitle")}
          {count > 0 && <span className="tabular-nums">{count}</span>}
        </Button>
      </div>
      <div className="relative min-h-0 flex-1 overflow-y-auto border-t [scrollbar-color:var(--input)_transparent] [scrollbar-width:thin]">
        {filtering && (
          <PanelFilters
            library={shown}
            index={index}
            view={view}
            onChange={change}
            onClear={() => change({ ...defaultView(listId), tab: view.tab, bySaga: view.bySaga })}
          />
        )}
        <WorkSections
          library={shown}
          view={view}
          // Already at the top of the panel, unless it is searched.
          works={query ? works : works.filter((work) => work !== current)}
        />
        {works.length === 0 && (
          <div className="flex flex-col items-center gap-3 px-4 py-8 text-muted-foreground text-sm">
            <p role="status">{t("panelNothing")}</p>
            {query && view.tab !== ALL_TYPES && (
              <Button variant="outline" size="sm" onClick={() => change({ tab: ALL_TYPES })}>
                {t("panelSearchAll")}
              </Button>
            )}
          </div>
        )}
      </div>
      <div className="shrink-0 border-t px-4 py-1.5">
        <Button
          variant="ghost"
          className="w-full text-muted-foreground"
          onClick={() => void actions.options("library")}
        >
          {t("panelAll")}
        </Button>
      </div>
    </>
  );
}

function TypeChoice({
  library,
  chosen,
  onChoose,
}: {
  library: Library;
  chosen: string;
  onChoose: (tab: string) => void;
}) {
  const tabs = useMemo(() => typeTabs(library), [library]);
  return (
    tabs.length > 0 && (
      <nav aria-label={t("types")} className="flex shrink-0 flex-wrap gap-x-5 border-b px-4">
        {tabs.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === chosen}
            className="-mb-px h-11 max-w-full cursor-pointer truncate border-transparent border-b-2 font-medium text-muted-foreground text-sm outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-pressed:border-foreground aria-pressed:text-foreground"
            onClick={() => onChoose(id)}
          >
            {name}
          </button>
        ))}
      </nav>
    )
  );
}

function WorkSections({
  library,
  view,
  works,
}: {
  library: Library;
  view: PanelView;
  works: readonly Work[];
}) {
  const { go } = usePanel();
  const select = useCallback((id: string) => go({ kind: "work", workId: id }), [go]);
  const sections = useMemo(
    () => (view.bySaga ? sagaSections(works, library) : [{ saga: null, works }]),
    [view.bySaga, works, library],
  );
  return sections.map(({ saga, works: own }) => (
    <section key={saga?.id ?? ""}>
      {(saga || sections.length > 1) && (
        <h2 className="px-4 pt-3.5 pb-1 font-semibold text-sm">{saga?.title ?? t("optNoSaga")}</h2>
      )}
      <ul>
        {own.map((work) => (
          <WorkRow key={work.id} {...rowOf(work)} onSelect={select} />
        ))}
      </ul>
    </section>
  ));
}
