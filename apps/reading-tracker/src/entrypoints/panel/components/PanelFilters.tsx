import { Button } from "@repo/ui/components/button";
import { useState } from "react";
import { ChoiceButtons } from "@/components/ChoiceButtons";
import { Fold } from "@/components/Fold";
import type { SearchItem } from "@/components/work-search";
import { groupLabel } from "@/components/work-text";
import {
  FavoriteChoice,
  type FilterProps,
  StateChoices,
  TagChoices,
} from "@/entrypoints/options/FilterChoices";
import { DEFAULT_SORT, tabsOf, toggle } from "@/entrypoints/options/library-view";
import { ALL_TYPES } from "@/entrypoints/options/route";
import { t } from "@/lib/i18n";
import type { Library } from "@/lib/model";
import type { PanelView } from "@/lib/storage";
import { countFilters, filtersOf, hidesStates } from "../lib/panel-list";
import { usePanel } from "../lib/use-panel";

/** The filters of the library that help to choose what to read. */
export function PanelFilters({
  all,
  library,
  index,
  view,
  type,
  onType,
  onChange,
  onClear,
}: {
  /** The whole list, to choose a type. */
  all: Library;
  /** The works of the type chosen. */
  library: Library;
  index: readonly SearchItem[];
  view: PanelView;
  /** Id of a type, or of a tab of the library. */
  type: string;
  onType: (type: string) => void;
  onChange: (change: Partial<PanelView>) => void;
  onClear: () => void;
}) {
  const { actions } = usePanel();
  const [open, setOpen] = useState<readonly string[]>(["type"]);
  const types = tabsOf(all, Object.values(all.works));
  const count = countFilters(view) + Number(type !== ALL_TYPES);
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
      </div>
      <Fold
        title={t("type")}
        summary={types.find(({ id }) => id === type)?.name ?? ""}
        highlight={type !== ALL_TYPES}
        onClear={type === ALL_TYPES ? undefined : () => onType(ALL_TYPES)}
        {...fold("type")}
      >
        <div className="px-2">
          <ChoiceButtons
            label={t("type")}
            options={types.map(({ id, name, count }) => [id, `${name} ${count}`] as const)}
            value={type}
            onChoose={onType}
          />
        </div>
      </Fold>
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
