import { Button } from "@repo/ui/components/button";
import { Checkbox } from "@repo/ui/components/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/select";
import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, ChevronRightIcon, XIcon } from "lucide-react";
import { type ReactNode, useId } from "react";
import { groupLabel } from "@/components/work-text";
import { type MessageKey, t } from "@/lib/i18n";
import { FILTER_SECTIONS, type FilterSection, type LibraryView } from "@/lib/storage";
import {
  FavoriteChoice,
  type FilterProps,
  RatingChart,
  SiteChoices,
  SORT_LABELS,
  StateChoices,
  spanLabel,
  TagChoices,
} from "./FilterChoices";
import { type Filters, type SortKey, toggle } from "./library-view";

const SORTS = [
  { by: "lastRead", label: "optColLast" },
  { by: "title", label: "formTitle" },
  { by: "progress", label: "optColProgress" },
  { by: "rating", label: "rating" },
  { by: "state", label: "optColState" },
] as const satisfies readonly { by: SortKey; label: MessageKey }[];

/** Sort and filters, next to the cards. The filters are folded, except the ones the user opens. */
export function CardFilters({
  view,
  onView,
  ...props
}: FilterProps & { view: LibraryView; onView: (change: Partial<LibraryView>) => void }) {
  const { sort, onSort, filters, onFilter, library } = props;
  const id = useId();
  const up = sort.direction === "ascending";
  const direction = t(SORT_LABELS[sort.by][sort.direction]);
  const Arrow = up ? ArrowUpIcon : ArrowDownIcon;
  const tagNames = new Map(library.tags.map((tag) => [tag.value, tag.label]));
  const siteNames = new Map(library.sites.map((site) => [site.id, site.name]));
  const nameOf = (names: ReadonlyMap<string, string>) => (value: string) =>
    names.get(value) ?? value;

  /** `chosen`: what the filter keeps, still told once it is folded. */
  const sections: Record<
    FilterSection,
    { title: string; chosen: string[]; none: Partial<Filters>; content: ReactNode }
  > = {
    rating: {
      title: t("rating"),
      chosen: [
        ...(filters.rating ? [spanLabel(filters.rating)] : []),
        ...(filters.unrated ? [t("optRatingNone")] : []),
      ],
      none: { rating: null, unrated: false },
      content: <RatingChart {...props} />,
    },
    state: {
      title: t("optColState"),
      chosen: filters.groups.map(groupLabel),
      none: { groups: [] },
      content: <StateChoices {...props} />,
    },
    tags: {
      title: t("optColTags"),
      chosen: [
        ...filters.tags.map(nameOf(tagNames)),
        ...filters.excluded.map((tag) => t("optWithoutTag", nameOf(tagNames)(tag))),
      ],
      none: { tags: [], excluded: [] },
      content: <TagChoices {...props} leave={(then) => then()} />,
    },
    sites: {
      title: t("optColSites"),
      chosen: filters.siteIds.map(nameOf(siteNames)),
      none: { siteIds: [] },
      content: <SiteChoices {...props} />,
    },
  };

  return (
    <aside
      aria-label={t("optFilterPane")}
      className="relative flex w-60 shrink-0 flex-col overflow-y-auto border-r px-4 pt-4 pb-5 [scrollbar-color:var(--input)_transparent] [scrollbar-width:thin] max-md:max-h-56 max-md:w-full max-md:border-r-0 max-md:border-b"
    >
      <h2 id={id} className="mb-2 font-semibold text-sm">
        {t("optSort")}
      </h2>
      <div className="flex gap-1.5">
        <Select
          value={sort.by}
          onValueChange={(value) => {
            const by = SORTS.find((item) => item.by === value)?.by;
            if (by) {
              const texts = by === "title" || by === "state";
              onSort({ by, direction: texts ? "ascending" : "descending" });
            }
          }}
        >
          <SelectTrigger aria-labelledby={id} className="min-w-0 flex-1">
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper">
            {SORTS.map(({ by, label }) => (
              <SelectItem key={by} value={by}>
                {t(label)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="icon"
          aria-label={direction}
          title={direction}
          onClick={() => onSort({ ...sort, direction: up ? "descending" : "ascending" })}
        >
          <Arrow />
        </Button>
      </div>
      <p className="mt-1.5 text-muted-foreground text-xs">{direction}</p>
      <label
        htmlFor={`${id}-saga`}
        className="mt-2 flex min-h-8 cursor-pointer items-center gap-2.5 text-sm"
      >
        <Checkbox
          id={`${id}-saga`}
          checked={view.bySaga}
          onCheckedChange={(on) => onView({ bySaga: on === true })}
        />
        {t("optBySaga")}
      </label>

      <div className="mt-3 flex items-center justify-between border-t pt-3">
        <h2 className="font-semibold text-sm">{t("optFiltersTitle")}</h2>
        <Button
          variant="link"
          className="h-7 p-0 text-muted-foreground text-xs underline"
          onClick={() =>
            onView({ openFilters: view.openFilters.length > 0 ? [] : [...FILTER_SECTIONS] })
          }
        >
          {t(view.openFilters.length > 0 ? "optFoldAll" : "optUnfoldAll")}
        </Button>
      </div>
      <div className="-mx-2 my-1">
        <FavoriteChoice {...props} />
      </div>
      {FILTER_SECTIONS.map((name) => {
        const { title, chosen, none, content } = sections[name];
        return (
          <FoldedFilter
            key={name}
            title={title}
            chosen={chosen}
            open={view.openFilters.includes(name)}
            onToggle={() => onView({ openFilters: toggle(view.openFilters, name) })}
            onClear={() => onFilter({ ...filters, ...none })}
          >
            {content}
          </FoldedFilter>
        );
      })}
    </aside>
  );
}

function FoldedFilter({
  title,
  chosen,
  open,
  onToggle,
  onClear,
  children,
}: {
  title: string;
  chosen: readonly string[];
  open: boolean;
  onToggle: () => void;
  onClear: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;
  const summary = chosen.join(", ");
  return (
    <section aria-labelledby={id} className="border-t">
      <div className="flex min-h-11 items-center">
        <h3 className="min-w-0 flex-1">
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={open}
            className="w-full justify-start gap-2 px-1 has-[>svg]:px-1"
            onClick={onToggle}
          >
            <Chevron aria-hidden="true" />
            <span id={id}>{title}</span>
            {summary && (
              <span
                title={summary}
                className="ml-auto min-w-0 truncate pl-2 font-normal text-rating text-xs"
              >
                {summary}
              </span>
            )}
          </Button>
        </h3>
        {summary && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("optFilterClear", title)}
            title={t("optFilterClear", title)}
            onClick={onClear}
          >
            <XIcon />
          </Button>
        )}
      </div>
      {open && <div className="-mx-2 px-1 pb-3">{children}</div>}
    </section>
  );
}
