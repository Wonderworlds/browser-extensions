import { Button } from "@repo/ui/components/button";
import { Input } from "@repo/ui/components/input";
import { ArrowLeftIcon, PlusIcon, SearchIcon } from "lucide-react";
import { type ReactNode, useCallback, useDeferredValue, useMemo, useState } from "react";
import { FavoritesFilter } from "@/components/FavoriteButton";
import { buildSearchIndex, searchWorks } from "@/components/work-search";
import { t } from "@/lib/i18n";
import type { Library } from "@/lib/model";
import type { Group } from "@/lib/progress";
import type { TabState } from "@/lib/tab-state";
import { buildUnits, rowOf, siteNamesOf, type Unit } from "../lib/units";
import { usePanel } from "../lib/use-panel";
import { OpenSiteCard } from "./OpenSiteCard";
import {
  CurrentCard,
  currentWork,
  MissingCard,
  UnknownWorkRow,
  unknownWorkTitle,
} from "./PageCard";
import { WorkRow } from "./WorkRow";

const GOING = [
  ["reading", "panelGroupReading"],
  ["upToDate", "panelGroupUpToDate"],
  ["todo", "stateTodo"],
  ["paused", "statePaused"],
] as const satisfies readonly (readonly [Group, string])[];

export function LibraryView({ library, tab }: { library: Library; tab: TabState }) {
  const { actions, go } = usePanel();
  const [showDone, setShowDone] = useState(false);
  const [favorites, setFavorites] = useState(false);
  const [query, setQuery] = useState("");
  const wanted = useDeferredValue(query.trim());
  const current = useMemo(() => currentWork(library, tab), [library, tab]);
  const unknown = unknownWorkTitle(library, tab);
  const units = useMemo(() => buildUnits(library), [library]);
  const empty = Object.keys(library.works).length === 0;
  const showCard = current !== null && !wanted && !showDone && !favorites;

  return (
    <>
      {tab.back && (
        <button
          type="button"
          onClick={() => void actions.back()}
          className="flex min-h-10 shrink-0 cursor-pointer items-center gap-2 border-b px-4 text-left font-medium text-[13px] outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
        >
          <ArrowLeftIcon className="size-3.5 shrink-0" />
          <span className="truncate">
            {t("panelBackTo", [tab.back.title || new URL(tab.back.url).host])}
          </span>
        </button>
      )}
      <div className="flex shrink-0 flex-col gap-3 border-b px-4 py-3">
        <OpenSiteCard sites={library.sites} tab={tab} />
        {unknown !== null && <UnknownWorkRow title={unknown} />}
        {showCard &&
          (current.live && tab.analysis?.missing ? (
            <MissingCard library={library} work={current.work} tab={tab} />
          ) : (
            <CurrentCard current={current} tab={tab} />
          ))}
        {empty ? (
          <Button variant="outline" onClick={() => go({ kind: "add", tab: "work" })}>
            <PlusIcon />
            {t("panelAdd")}
          </Button>
        ) : (
          <Filters
            units={units}
            showDone={showDone}
            onShowDone={setShowDone}
            favorites={favorites}
            onFavorites={setFavorites}
            query={query}
            onQuery={setQuery}
          />
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {empty ? (
          <div className="flex flex-col gap-2 py-10 text-center">
            <h2 className="font-semibold text-base">{t("panelEmpty")}</h2>
            <p className="text-muted-foreground text-sm">{t("panelEmptyHow")}</p>
          </div>
        ) : (
          <WorkLists
            library={library}
            units={units}
            query={wanted}
            favorites={favorites}
            showDone={showDone}
            hiddenId={showCard ? current.work.id : null}
          />
        )}
        <Button
          variant="link"
          className="mt-3 w-full text-[13px]"
          onClick={() => void actions.options("library")}
        >
          {t("panelAll")}
        </Button>
      </div>
    </>
  );
}

function Filters({
  units,
  showDone,
  onShowDone,
  favorites,
  onFavorites,
  query,
  onQuery,
}: {
  units: readonly Unit[];
  showDone: boolean;
  onShowDone: (done: boolean) => void;
  favorites: boolean;
  onFavorites: (favorites: boolean) => void;
  query: string;
  onQuery: (query: string) => void;
}) {
  const { go } = usePanel();
  const done = units.filter((unit) => unit.group === "done").length;
  return (
    <>
      {/* Favorites are displayed whatever their state. */}
      {/* biome-ignore lint/a11y/useSemanticElements: two buttons, not form fields */}
      <div
        hidden={favorites}
        role="group"
        aria-label={t("panelFilter")}
        className="grid grid-cols-2 gap-1 [&[hidden]]:hidden rounded-lg bg-muted p-[3px]"
      >
        {[false, true].map((value) => (
          <Button
            key={String(value)}
            variant="ghost"
            size="sm"
            aria-pressed={showDone === value}
            className="aria-pressed:bg-background aria-pressed:shadow-sm"
            onClick={() => onShowDone(value)}
          >
            {value
              ? t("panelFilterDone", [String(done)])
              : t("panelFilterGoing", [String(units.length - done)])}
          </Button>
        ))}
      </div>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <SearchIcon
            aria-hidden="true"
            className="absolute top-2.5 left-3 size-4 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label={t("panelSearch")}
            placeholder={t("panelSearch")}
            className="pl-9 text-sm"
            value={query}
            onChange={(event) => onQuery(event.target.value)}
          />
        </div>
        <FavoritesFilter on={favorites} onChange={onFavorites} />
        <Button
          size="icon"
          aria-label={t("panelAdd")}
          title={t("panelAdd")}
          onClick={() => go({ kind: "add", tab: "work" })}
        >
          <PlusIcon />
        </Button>
      </div>
    </>
  );
}

function WorkLists({
  library,
  units,
  query,
  favorites,
  showDone,
  hiddenId,
}: {
  library: Library;
  units: readonly Unit[];
  query: string;
  favorites: boolean;
  showDone: boolean;
  /** Work already displayed by the card. */
  hiddenId: string | null;
}) {
  const { go } = usePanel();
  const [openSaga, setOpenSaga] = useState<string | null>(null);
  const select = useCallback((id: string) => go({ kind: "work", workId: id }), [go]);
  const toggleSaga = useCallback(
    (key: string) => setOpenSaga((open) => (open === key ? null : key)),
    [],
  );
  const index = useMemo(() => buildSearchIndex(library), [library]);
  const found = useMemo(() => {
    const names = siteNamesOf(library);
    const works = query ? searchWorks(index, query) : index.map((item) => item.work);
    return works.filter((work) => !favorites || work.favorite).map((work) => rowOf(work, names));
  }, [library, index, query, favorites]);

  if (query || favorites) {
    return found.length === 0 ? (
      <Nothing text={t(query ? "panelNothing" : "panelNoFavorite")} />
    ) : (
      <Section title={t(favorites ? "panelFavorites" : "panelResults")}>
        {found.map((row) => (
          <WorkRow key={row.id} {...row} selectId={row.id} onSelect={select} />
        ))}
      </Section>
    );
  }

  const rows = (group: Group) =>
    units
      .filter((unit) => unit.group === group && unit.key !== hiddenId)
      .map((unit) => (
        <UnitRows
          key={unit.key}
          unit={unit}
          expanded={openSaga === unit.key}
          onToggle={toggleSaga}
          onSelect={select}
        />
      ));

  if (showDone) {
    const done = rows("done");
    return done.length === 0 ? (
      <Nothing text={t("panelNothing")} />
    ) : (
      <ul className="pt-2">{done}</ul>
    );
  }
  return GOING.map(([group, title]) => {
    const items = rows(group);
    return (
      items.length > 0 && (
        <Section key={group} title={t(title)}>
          {items}
        </Section>
      )
    );
  });
}

function UnitRows({
  unit,
  expanded,
  onToggle,
  onSelect,
}: {
  unit: Unit;
  expanded: boolean;
  onToggle: (key: string) => void;
  onSelect: (id: string) => void;
}) {
  if (unit.volumes.length === 0) {
    return <WorkRow {...unit.row} selectId={unit.row.id} onSelect={onSelect} />;
  }
  return (
    <>
      <WorkRow {...unit.row} expanded={expanded} selectId={unit.key} onSelect={onToggle} />
      {expanded &&
        unit.volumes.map((row) => (
          <WorkRow key={row.id} {...row} nested selectId={row.id} onSelect={onSelect} />
        ))}
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="pt-4 pb-1 font-semibold text-muted-foreground text-xs">{title}</h2>
      <ul>{children}</ul>
    </section>
  );
}

function Nothing({ text }: { text: string }) {
  return (
    <p role="status" className="py-8 text-center text-[13px] text-muted-foreground">
      {text}
    </p>
  );
}
