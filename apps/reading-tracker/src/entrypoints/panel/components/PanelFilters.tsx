import { Button } from "@repo/ui/components/button";
import { useState } from "react";
import { Fold } from "@/components/Fold";
import type { SearchItem } from "@/components/work-search";
import { groupLabel } from "@/components/work-text";
import {
  Choice,
  FavoriteChoice,
  type FilterProps,
  StateChoices,
  TagChoices,
} from "@/entrypoints/options/FilterChoices";
import { DEFAULT_SORT, toggle } from "@/entrypoints/options/library-view";
import { t } from "@/lib/i18n";
import type { Library } from "@/lib/model";
import type { PanelView } from "@/lib/storage";
import { countFilters, filtersOf, hidesStates } from "../lib/panel-list";
import { usePanel } from "../lib/use-panel";

/** The filters of the library that help to choose what to read. */
export function PanelFilters({
  library,
  index,
  view,
  onChange,
  onClear,
}: {
  library: Library;
  index: readonly SearchItem[];
  view: PanelView;
  onChange: (change: Partial<PanelView>) => void;
  onClear: () => void;
}) {
  const { actions } = usePanel();
  const [open, setOpen] = useState<readonly string[]>([]);
  const count = countFilters(view);
  const labels = new Map(library.tags.map((tag) => [tag.value, tag.label]));
  const nameOf = (tag: string) => labels.get(tag) ?? tag;
  const props: FilterProps = {
    library,
    index,
    filters: filtersOf(view),
    onFilter: ({ favorites, groups, tags, excluded, anyTag }) =>
      onChange({
        favorites,
        groups: [...groups],
        tags: [...tags],
        excluded: [...excluded],
        anyTag,
      }),
    sort: DEFAULT_SORT, // Always the last reading first.
    onSort: () => {},
    onManageTags: () => void actions.options("tags"),
  };
  const fold = (name: string) => ({
    open: open.includes(name),
    onToggle: () => setOpen(toggle(open, name)),
  });
  const chosenTags = [
    ...view.tags.map(nameOf),
    ...view.excluded.map((tag) => t("optWithoutTag", nameOf(tag))),
  ];
  return (
    <section aria-label={t("optFiltersTitle")} className="border-b bg-muted/40 px-4 pt-1.5">
      <div className="-mx-2 mb-1.5">
        <FavoriteChoice {...props} />
        <Choice
          label={t("optBySaga")}
          checked={view.bySaga}
          onChange={(bySaga) => onChange({ bySaga })}
        />
      </div>
      <Fold
        title={t("optColState")}
        summary={
          view.groups.length > 0
            ? view.groups.map(groupLabel).join(", ")
            : hidesStates(view)
              ? t("panelStatesDefault")
              : ""
        }
        highlight={view.groups.length > 0}
        onClear={view.groups.length > 0 ? () => onChange({ groups: [] }) : undefined}
        {...fold("state")}
      >
        <StateChoices {...props} />
      </Fold>
      <Fold
        title={t("optColTags")}
        summary={chosenTags.join(", ")}
        highlight
        onClear={chosenTags.length > 0 ? () => onChange({ tags: [], excluded: [] }) : undefined}
        {...fold("tags")}
      >
        <TagChoices {...props} leave={(then) => then()} />
      </Fold>
      {count > 0 && (
        <Button variant="ghost" size="sm" className="mb-1.5 -ml-2" onClick={onClear}>
          {t("optClear")}
        </Button>
      )}
    </section>
  );
}
