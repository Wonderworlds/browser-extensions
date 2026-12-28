import { Button } from "@repo/ui/components/button";
import { Input } from "@repo/ui/components/input";
import { cn } from "@repo/ui/lib/utils";
import { ListFilterIcon, PlusIcon, SearchIcon } from "lucide-react";
import { useCallback, useDeferredValue, useMemo, useState } from "react";
import { buildSearchIndex } from "@/components/work-search";
import { libraryOfTab, type TabCount } from "@/entrypoints/options/library-view";
import { ALL_TYPES } from "@/entrypoints/options/route";
import { t } from "@/lib/i18n";
import type { Library, Work } from "@/lib/model";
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
  const { view, chosen, change, choose } = usePanelView(listId, library, tab.siteId);
  const [filtering, setFiltering] = useState(false);
  const [text, setText] = useState("");
  const query = useDeferredValue(text.trim());
  const current = tab.workId === null ? undefined : library.works[tab.workId];
  const shown = useMemo(() => libraryOfTab(library, chosen), [library, chosen]);
  const index = useMemo(() => buildSearchIndex(shown), [shown]);
  const works = useMemo(
    () => worksOfPanel(library, view, chosen, query, index),
    [library, view, chosen, query, index],
  );
  const tabs = useMemo(() => typeTabs(library), [library]);
  // The tabs already show the type; without them, the button tells that the list is not whole.
  const typed = chosen !== ALL_TYPES && !tabs.some(({ id }) => id === chosen);
  const count = countFilters(view) + Number(typed);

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
      <TypeTabs tabs={tabs} chosen={chosen} onChoose={choose} />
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
            all={library}
            library={shown}
            index={index}
            view={view}
            type={chosen}
            onType={choose}
            onChange={change}
            onClear={() => choose(ALL_TYPES, defaultView(listId))}
          />
        )}
        <WorkList
          // Already at the top of the panel, unless it is searched.
          works={query ? works : works.filter((work) => work !== current)}
        />
        {works.length === 0 && (
          <div className="flex flex-col items-center gap-3 px-4 py-8 text-muted-foreground text-sm">
            <p role="status">{t("panelNothing")}</p>
            {chosen !== ALL_TYPES && (
              <Button variant="outline" size="sm" onClick={() => choose(ALL_TYPES)}>
                {t(query ? "panelSearchAll" : "panelAllTypes")}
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

function TypeTabs({
  tabs,
  chosen,
  onChoose,
}: {
  tabs: readonly TabCount[];
  chosen: string;
  onChoose: (tab: string) => void;
}) {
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

function WorkList({ works }: { works: readonly Work[] }) {
  const { go } = usePanel();
  const select = useCallback((id: string) => go({ kind: "work", workId: id }), [go]);
  return (
    <ul>
      {works.map((work) => (
        <WorkRow key={work.id} {...rowOf(work)} onSelect={select} />
      ))}
    </ul>
  );
}
