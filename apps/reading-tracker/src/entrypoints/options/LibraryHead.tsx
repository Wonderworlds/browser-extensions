import { Button } from "@repo/ui/components/button";
import { Checkbox } from "@repo/ui/components/checkbox";
import { Input } from "@repo/ui/components/input";
import { Popover, PopoverContent, PopoverTrigger } from "@repo/ui/components/popover";
import { TableHead } from "@repo/ui/components/table";
import { cn } from "@repo/ui/lib/utils";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  ChevronDownIcon,
  ListFilterIcon,
  MinusIcon,
  StarIcon,
} from "lucide-react";
import { type ReactNode, useId, useMemo, useRef, useState } from "react";
import { ratingNumber } from "@/components/StarRating";
import type { SearchItem } from "@/components/work-search";
import { groupLabel } from "@/components/work-text";
import { type MessageKey, t } from "@/lib/i18n";
import type { Library } from "@/lib/model";
import { fold } from "@/lib/text";
import {
  countChoices,
  countTagChoices,
  cycleTag,
  type Facet,
  type Filters,
  GROUP_ORDER,
  RATING_ORDER,
  RATING_RANGES,
  type RatingRange,
  type Sort,
  type SortKey,
  sortTags,
  type TagChoice,
  tagChoice,
  toggle,
} from "./library-view";

/** Headers of the library table: each one opens the sort and the filter of its column. */

export interface HeadProps {
  library: Library;
  index: readonly SearchItem[];
  filters: Filters;
  onFilter: (filters: Filters) => void;
  sort: Sort;
  onSort: (sort: Sort) => void;
  onManageTags: () => void;
  /** The works of all the types are displayed: each one tells its own. */
  showType: boolean;
}

const DIRECTIONS = ["ascending", "descending"] as const;
const SORT_LABELS: Record<SortKey, Record<Sort["direction"], MessageKey>> = {
  title: { ascending: "optSortTitleUp", descending: "optSortTitleDown" },
  state: { ascending: "optSortStateUp", descending: "optSortStateDown" },
  progress: { ascending: "optSortProgressUp", descending: "optSortProgressDown" },
  rating: { ascending: "optSortRatingUp", descending: "optSortRatingDown" },
  lastRead: { ascending: "optSortLastUp", descending: "optSortLastDown" },
};

export function ratingLabel(range: RatingRange): string {
  const limits = RATING_RANGES[range];
  if (limits === null) {
    return t("optRatingNone");
  }
  return range === "low"
    ? t("optRatingTo", ratingNumber(limits[1]))
    : t("optRatingFrom", ratingNumber(limits[0]));
}

/** The cells between the checkbox and the buttons of the rows. */
export function LibraryHead(props: HeadProps) {
  const { filters, library } = props;
  return (
    <>
      <ColumnHead {...props} label={t("optColWork")} by="title" filtered={filters.favorites}>
        <Choice
          label={t("optFavoritesOnly")}
          checked={filters.favorites}
          onChange={(favorites) => props.onFilter({ ...filters, favorites })}
        />
      </ColumnHead>
      {props.showType && <TableHead className="w-22">{t("type")}</TableHead>}
      <ColumnHead
        {...props}
        label={t("optColState")}
        by="state"
        className="w-26"
        filtered={filters.groups.length > 0}
      >
        <Choices
          {...props}
          facet="groups"
          options={GROUP_ORDER.map((value) => ({ value, label: groupLabel(value) }))}
          onToggle={(group) =>
            props.onFilter({ ...filters, groups: toggle(filters.groups, group) })
          }
        />
      </ColumnHead>
      <ColumnHead {...props} label={t("optColProgress")} by="progress" className="w-32" />
      <ColumnHead
        {...props}
        label={t("rating")}
        by="rating"
        className="w-36"
        filtered={filters.rating !== null}
      >
        <RatingChoices {...props} />
      </ColumnHead>
      <ColumnHead
        {...props}
        label={t("optColTags")}
        className="w-28"
        filtered={filters.tags.length + filters.excluded.length > 0}
      >
        {(leave) => <TagChoices {...props} leave={leave} />}
      </ColumnHead>
      <ColumnHead
        {...props}
        label={t("optColSites")}
        className="w-30"
        filtered={filters.siteIds.length > 0}
      >
        <Choices
          {...props}
          facet="siteIds"
          options={library.sites.map((site) => ({ value: site.id, label: site.name }))}
          onToggle={(site) =>
            props.onFilter({ ...filters, siteIds: toggle(filters.siteIds, site) })
          }
        />
      </ColumnHead>
      <ColumnHead {...props} label={t("optColLast")} by="lastRead" className="w-40" />
    </>
  );
}

/** Closes the menu, then does something else: an open menu would take the focus back. */
type Leave = (then: () => void) => void;

function ColumnHead({
  label,
  by,
  sort,
  onSort,
  filtered = false,
  className,
  children,
}: {
  label: string;
  /** Not given: the column cannot be sorted. */
  by?: SortKey;
  sort: Sort;
  onSort: (sort: Sort) => void;
  filtered?: boolean;
  className?: string;
  /** The filter of the column. */
  children?: ReactNode | ((leave: Leave) => ReactNode);
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const next = useRef<(() => void) | null>(null);
  const leave: Leave = (then) => {
    next.current = then;
    setOpen(false);
  };
  const sorted = by !== undefined && sort.by === by;
  const Arrow = sort.direction === "ascending" ? ArrowUpIcon : ArrowDownIcon;
  return (
    <TableHead
      aria-label={label}
      aria-sort={by && (sorted ? sort.direction : "none")}
      className={className}
    >
      {/* Modal: the click that closes it does not also expand a row. */}
      <Popover modal open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            ref={trigger}
            variant="ghost"
            size="sm"
            className={cn(
              "-ml-2 gap-1 px-2 has-[>svg]:px-2 aria-expanded:bg-accent",
              (sorted || filtered) && "text-foreground",
            )}
          >
            {label}
            {filtered && (
              <>
                <ListFilterIcon aria-hidden="true" className="size-3.5 text-rating" />
                <span className="sr-only">{t("optHeadFiltered")}</span>
              </>
            )}
            {sorted && <Arrow aria-hidden="true" className="size-3.5" />}
            <ChevronDownIcon aria-hidden="true" className="size-3.5 opacity-60" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-60 p-1.5"
          aria-label={t("optHeadMenu", label)}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            trigger.current?.focus();
            next.current?.();
            next.current = null;
          }}
        >
          {by &&
            DIRECTIONS.map((direction) => (
              <MenuButton
                key={direction}
                on={sorted && sort.direction === direction}
                onClick={() => {
                  onSort({ by, direction });
                  setOpen(false);
                }}
              >
                {t(SORT_LABELS[by][direction])}
              </MenuButton>
            ))}
          {by && children && <hr className="my-1.5" />}
          {typeof children === "function" ? children(leave) : children}
        </PopoverContent>
      </Popover>
    </TableHead>
  );
}

function MenuButton({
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

function Choice({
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

type FacetProps = Pick<HeadProps, "library" | "index" | "filters">;

const useCounts = ({ library, index, filters }: FacetProps, facet: Exclude<Facet, "tags">) =>
  useMemo(() => countChoices(library, filters, facet, index), [library, filters, facet, index]);

function Choices<T extends string>({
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

function RatingChoices(props: HeadProps) {
  const { filters, onFilter } = props;
  const counts = useCounts(props, "rating");
  return RATING_ORDER.map((range) => {
    const on = filters.rating === range;
    return (
      <MenuButton
        key={range}
        on={on}
        onClick={() => onFilter({ ...filters, rating: on ? null : range })}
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

function TagChoices({
  library,
  index,
  filters,
  onFilter,
  onManageTags,
  leave,
}: HeadProps & { leave: Leave }) {
  const [text, setText] = useState("");
  const options = useMemo(() => sortTags(library.tags), [library.tags]);
  const counts = useMemo(() => countTagChoices(library, filters, index), [library, filters, index]);
  const wanted = fold(text.trim());
  const shown = options.filter(({ label }) => fold(label).includes(wanted));
  const modes = [
    { any: false, label: t("optTagsAll") },
    { any: true, label: t("optTagsAny") },
  ];
  return (
    <>
      {/* First: it takes the focus when the menu opens. */}
      <Input
        type="search"
        aria-label={t("optTagSearch")}
        placeholder={t("optTagSearch")}
        className="mb-1.5 h-8 text-sm"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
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
      <div className="max-h-72 overflow-y-auto [scrollbar-color:var(--input)_transparent] [scrollbar-width:thin]">
        {shown.map(({ value, label }) => (
          <TagButton
            key={value}
            label={label}
            count={counts.get(value) ?? 0}
            choice={tagChoice(filters, value)}
            onClick={() => onFilter(cycleTag(filters, value))}
          />
        ))}
        {shown.length === 0 && (
          <p role="status" className="px-2 py-1.5 text-muted-foreground">
            {t("optTagNoMatch")}
          </p>
        )}
      </div>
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

/** Included, excluded or neither: more than a checkbox can say. */
function TagButton({
  label,
  count,
  choice,
  onClick,
}: {
  label: string;
  count: number;
  choice: TagChoice;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-auto min-h-8 w-full justify-start gap-2.5 whitespace-normal px-2 text-left font-normal"
      onClick={onClick}
    >
      <span
        aria-hidden="true"
        className={cn(
          "flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-input [&_svg]:size-3.5",
          choice === "included" && "border-primary bg-primary text-primary-foreground",
          choice === "excluded" && "border-destructive bg-destructive text-white",
        )}
      >
        {choice === "included" && <CheckIcon />}
        {choice === "excluded" && <MinusIcon />}
      </span>
      <span
        className={cn(
          "min-w-0 break-words",
          choice === "excluded" && "text-muted-foreground line-through",
        )}
      >
        {label}
      </span>
      {choice && (
        <span className="sr-only">
          {t(choice === "included" ? "optTagIncluded" : "optTagExcluded")}
        </span>
      )}
      <Count>{count}</Count>
    </Button>
  );
}
