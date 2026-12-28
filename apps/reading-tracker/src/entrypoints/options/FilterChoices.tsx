import { Button } from "@repo/ui/components/button";
import { Checkbox } from "@repo/ui/components/checkbox";
import { cn } from "@repo/ui/lib/utils";
import { StarIcon } from "lucide-react";
import { type ReactNode, useId, useMemo } from "react";
import { ratingNumber } from "@/components/StarRating";
import type { SearchItem } from "@/components/work-search";
import { groupLabel } from "@/components/work-text";
import { type MessageKey, plural, t } from "@/lib/i18n";
import { type Library, MAX_RATING } from "@/lib/model";
import {
  countChoices,
  countRatings,
  countTagChoices,
  cycleTag,
  type Facet,
  type Filters,
  GROUP_ORDER,
  pickRating,
  RATING_ORDER,
  RATING_STEPS,
  type RatingRange,
  type RatingSpan,
  ratingFilter,
  ratingRange,
  type Sort,
  type SortKey,
  sortTags,
  tagChoice,
  toggle,
} from "./library-view";
import { TagButton, TagList } from "./TagList";

/** Sort and filters of the library: in the headers of the table, and next to the cards. */

export interface FilterProps {
  library: Library;
  index: readonly SearchItem[];
  filters: Filters;
  onFilter: (filters: Filters) => void;
  sort: Sort;
  onSort: (sort: Sort) => void;
  onManageTags: () => void;
}

/** Closes the menu, then does something else: an open menu would take the focus back. */
export type Leave = (then: () => void) => void;

export const DIRECTIONS = ["ascending", "descending"] as const;
export const SORT_LABELS: Record<SortKey, Record<Sort["direction"], MessageKey>> = {
  title: { ascending: "optSortTitleUp", descending: "optSortTitleDown" },
  state: { ascending: "optSortStateUp", descending: "optSortStateDown" },
  progress: { ascending: "optSortProgressUp", descending: "optSortProgressDown" },
  rating: { ascending: "optSortRatingUp", descending: "optSortRatingDown" },
  lastRead: { ascending: "optSortLastUp", descending: "optSortLastDown" },
};

export function ratingLabel(range: RatingRange): string {
  const { rating } = ratingFilter(range);
  return rating ? spanLabel(rating) : t("optRatingNone");
}

/** "4 and more", "2.5 and less", "3 to 4". */
export function spanLabel({ min, max }: RatingSpan): string {
  if (min === max) {
    return ratingNumber(min);
  }
  if (max === MAX_RATING) {
    return t("optRatingFrom", ratingNumber(min));
  }
  return min === RATING_STEPS[0]
    ? t("optRatingTo", ratingNumber(max))
    : t("optRatingBetween", [ratingNumber(min), ratingNumber(max)]);
}

export function MenuButton({
  on,
  onClick,
  children,
}: {
  on: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-pressed={on}
      className="w-full justify-start px-2 font-normal aria-pressed:bg-accent aria-pressed:font-medium"
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

const Count = ({ children }: { children: number }) => (
  <span className="ml-auto text-muted-foreground text-xs tabular-nums">{children}</span>
);

export function Choice({
  label,
  count,
  checked,
  onChange,
}: {
  label: string;
  count?: number;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className="flex min-h-8 cursor-pointer items-center gap-2.5 rounded-sm px-2 text-sm hover:bg-accent"
    >
      <Checkbox id={id} checked={checked} onCheckedChange={(on) => onChange(on === true)} />
      <span className="min-w-0 break-words">{label}</span>
      {count !== undefined && <Count>{count}</Count>}
    </label>
  );
}

type FacetProps = Pick<FilterProps, "library" | "index" | "filters">;

const useCounts = ({ library, index, filters }: FacetProps, facet: Exclude<Facet, "tags">) =>
  useMemo(() => countChoices(library, filters, facet, index), [library, filters, facet, index]);

export function Choices<T extends string>({
  facet,
  options,
  onToggle,
  ...props
}: FacetProps & {
  facet: Exclude<Facet, "rating" | "tags">;
  options: readonly { value: T; label: string }[];
  onToggle: (value: T) => void;
}) {
  const counts = useCounts(props, facet);
  const chosen: readonly string[] = props.filters[facet];
  return (
    <div className="max-h-72 overflow-y-auto [scrollbar-color:var(--input)_transparent] [scrollbar-width:thin]">
      {options.map(({ value, label }) => (
        <Choice
          key={value}
          label={label}
          count={counts.get(value) ?? 0}
          checked={chosen.includes(value)}
          onChange={() => onToggle(value)}
        />
      ))}
    </div>
  );
}

export function RatingChoices(props: FilterProps) {
  const { filters, onFilter } = props;
  const counts = useCounts(props, "rating");
  return RATING_ORDER.map((range) => {
    const on = ratingRange(filters) === range;
    return (
      <MenuButton
        key={range}
        on={on}
        onClick={() => onFilter({ ...filters, ...ratingFilter(on ? null : range) })}
      >
        <StarIcon
          aria-hidden="true"
          className={cn(
            "text-transparent",
            range === "none" ? "fill-muted-foreground/30" : "fill-rating",
          )}
        />
        {ratingLabel(range)}
        <Count>{counts.get(range) ?? 0}</Count>
      </MenuButton>
    );
  });
}

export function TagChoices({
  library,
  index,
  filters,
  onFilter,
  onManageTags,
  leave,
}: FilterProps & { leave: Leave }) {
  const tags = useMemo(() => sortTags(library.tags), [library.tags]);
  const counts = useMemo(() => countTagChoices(library, filters, index), [library, filters, index]);
  const modes = [
    { any: false, label: t("optTagsAll") },
    { any: true, label: t("optTagsAny") },
  ];
  return (
    <>
      <TagList
        tags={tags}
        className="max-h-72"
        tools={() => (
          <>
            {/* biome-ignore lint/a11y/useSemanticElements: buttons, not the fields of a form */}
            <div
              role="group"
              aria-label={t("optCombineTags")}
              className="mb-1.5 flex gap-0.5 rounded-md bg-muted p-0.5"
            >
              {modes.map(({ any, label }) => (
                <Button
                  key={label}
                  variant="ghost"
                  size="xs"
                  className="flex-1 aria-pressed:bg-background aria-pressed:shadow-xs"
                  aria-pressed={filters.anyTag === any}
                  onClick={() => onFilter({ ...filters, anyTag: any })}
                >
                  {label}
                </Button>
              ))}
            </div>
            <p className="px-2 pb-1 text-muted-foreground text-xs">{t("optTagCycle")}</p>
          </>
        )}
      >
        {({ value, label }) => {
          const choice = tagChoice(filters, value);
          return (
            <TagButton
              label={label}
              count={counts.get(value) ?? 0}
              mark={choice && (choice === "included" ? "check" : "minus")}
              said={
                choice ? t(choice === "included" ? "optTagIncluded" : "optTagExcluded") : undefined
              }
              onClick={() => onFilter(cycleTag(filters, value))}
            />
          );
        }}
      </TagList>
      <hr className="my-1.5" />
      <Button
        variant="ghost"
        size="sm"
        className="w-full justify-start px-2 font-normal"
        onClick={() => leave(onManageTags)}
      >
        {t("optManageTags")}
      </Button>
    </>
  );
}

export function StateChoices(props: FilterProps) {
  const { filters, onFilter } = props;
  return (
    <Choices
      {...props}
      facet="groups"
      options={GROUP_ORDER.map((value) => ({ value, label: groupLabel(value) }))}
      onToggle={(group) => onFilter({ ...filters, groups: toggle(filters.groups, group) })}
    />
  );
}

export function SiteChoices(props: FilterProps) {
  const { filters, onFilter, library } = props;
  return (
    <Choices
      {...props}
      facet="siteIds"
      options={library.sites.map((site) => ({ value: site.id, label: site.name }))}
      onToggle={(site) => onFilter({ ...filters, siteIds: toggle(filters.siteIds, site) })}
    />
  );
}

export function FavoriteChoice({ filters, onFilter }: FilterProps) {
  return (
    <Choice
      label={t("optFavoritesOnly")}
      checked={filters.favorites}
      onChange={(favorites) => onFilter({ ...filters, favorites })}
    />
  );
}

/** Works of each rating. A click keeps one rating, a second one all of them up to there. */
export function RatingChart(props: FilterProps) {
  const { library, filters, index, onFilter } = props;
  const counts = useMemo(() => countRatings(library, filters, index), [library, filters, index]);
  const unrated = useCounts(props, "rating").get("none") ?? 0;
  const top = Math.max(1, ...counts);
  const { rating } = filters;
  return (
    <>
      {/* biome-ignore lint/a11y/useSemanticElements: buttons, not the fields of a form */}
      <div
        role="group"
        aria-label={t("optRatingChart")}
        className="flex h-14 items-stretch gap-0.5"
      >
        {RATING_STEPS.map((step, at) => {
          const count = counts[at] ?? 0;
          const label = plural(
            count,
            t("optRatingBarOne", [ratingNumber(step), String(count)]),
            t("optRatingBarMany", [ratingNumber(step), String(count)]),
          );
          const on = rating !== null && step >= rating.min && step <= rating.max;
          return (
            <button
              key={step}
              type="button"
              aria-pressed={on}
              aria-label={label}
              title={label}
              className="flex min-w-0 flex-1 items-end rounded-sm outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
              onClick={() => onFilter({ ...filters, rating: pickRating(rating, step) })}
            >
              <span
                className={cn(
                  "w-full rounded-t-sm",
                  on || (rating === null && !filters.unrated)
                    ? "bg-rating"
                    : "bg-muted-foreground/40",
                )}
                style={{ height: `${Math.max(5, (count / top) * 100)}%` }}
              />
            </button>
          );
        })}
      </div>
      <div className="mt-1 mb-1 flex justify-between text-muted-foreground text-xs">
        <span>{ratingNumber(RATING_STEPS[0] ?? 0)}</span>
        <span className="text-foreground">{rating ? spanLabel(rating) : t("optRatingAll")}</span>
        <span>{ratingNumber(MAX_RATING)}</span>
      </div>
      <Choice
        label={t("optRatingNone")}
        count={unrated}
        checked={filters.unrated}
        onChange={(on) => onFilter({ ...filters, unrated: on })}
      />
    </>
  );
}
