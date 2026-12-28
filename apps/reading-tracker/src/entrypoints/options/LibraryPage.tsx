import { Button } from "@repo/ui/components/button";
import { useDeferredValue, useMemo, useState } from "react";
import { buildSearchIndex } from "@/components/work-search";
import { plural, t } from "@/lib/i18n";
import type { Library } from "@/lib/model";
import { LibraryFilters } from "./LibraryFilters";
import {
  countTags,
  DEFAULT_SORT,
  type Filters,
  filterWorks,
  hasFilters,
  NO_FILTERS,
  nextSort,
  type Sort,
  sortWorks,
  toggleTag,
  validFilters,
} from "./library-view";
import { ManageTags } from "./ManageTags";
import { SelectionBar } from "./SelectionBar";
import { WorksTable } from "./WorksTable";
import { WorkTags } from "./WorkTags";

const showSection = (section: "library" | "tags") => {
  location.hash = section;
};

function countTitle(shown: number, all: number, filtered: boolean): string {
  if (filtered) {
    return t("optWorksFiltered", [String(shown), String(all)]);
  }
  return plural(all, t("optWorksOne", String(all)), t("optWorksMany", String(all)));
}

export function LibraryPage({
  library,
  managingTags,
}: {
  library: Library;
  managingTags: boolean;
}) {
  const [wanted, setFilters] = useState<Filters>(NO_FILTERS);
  const [sort, setSort] = useState<Sort>(DEFAULT_SORT);
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set());
  /** Works whose tags are edited in the side pane. */
  const [tagged, setTagged] = useState<readonly string[] | null>(null);

  const filters = useMemo(() => validFilters(wanted, library), [wanted, library]);
  // Typing stays fluid: the table follows when it can.
  const applied = useDeferredValue(filters);
  const index = useMemo(() => buildSearchIndex(library), [library]);
  const works = useMemo(
    () => sortWorks(filterWorks(library, applied, index), sort),
    [library, applied, index, sort],
  );
  const tags = useMemo(() => countTags(library), [library]);

  // Only what is displayed can be changed: a hidden work never is by surprise.
  const selected = useMemo(
    () => works.filter((work) => selection.has(work.id)).map((work) => work.id),
    [works, selection],
  );
  const all = Object.keys(library.works).length;
  const editTags = (ids: readonly string[]) => {
    if (managingTags) {
      showSection("library");
    }
    setTagged(ids);
  };
  const clear = () => setFilters(NO_FILTERS);

  if (all === 0) {
    return <EmptyLibrary />;
  }
  return (
    <main className="flex flex-1 flex-col gap-3 px-6 py-5 md:px-12">
      <LibraryFilters
        title={countTitle(works.length, all, hasFilters(filters))}
        filters={filters}
        sites={library.sites}
        tags={tags}
        onChange={setFilters}
        onClear={clear}
        onManageTags={() => {
          setTagged(null);
          showSection("tags");
        }}
      />
      {selected.length > 0 && (
        <SelectionBar
          library={library}
          ids={selected}
          onEditTags={() => editTags(selected)}
          onClear={() => setSelection(new Set())}
        />
      )}
      <WorksTable
        works={works}
        library={library}
        sort={sort}
        onSort={(by) => setSort((current) => nextSort(current, by))}
        selected={selected}
        onSelect={setSelection}
        onEditTags={editTags}
        onFilterTag={(tag) =>
          setFilters((current) =>
            current.tags.includes(tag)
              ? current
              : { ...current, tags: toggleTag(current.tags, tag) },
          )
        }
      />
      {works.length === 0 && (
        <div className="flex flex-col items-center gap-3 py-12 text-muted-foreground text-sm">
          <p role="status">{t("optNoMatch")}</p>
          <Button variant="outline" size="sm" onClick={clear}>
            {t("optClear")}
          </Button>
        </div>
      )}
      {tagged ? (
        <WorkTags
          key={tagged.join(" ")}
          ids={tagged}
          library={library}
          tags={tags.tags}
          onClose={() => setTagged(null)}
        />
      ) : (
        managingTags && (
          <ManageTags
            tags={tags.tags}
            onClose={() => showSection("library")}
            onRenamed={(from, to) =>
              setFilters((current) => ({
                ...current,
                tags: [...new Set(current.tags.map((tag) => (tag === from ? to : tag)))],
              }))
            }
          />
        )
      )}
    </main>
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
