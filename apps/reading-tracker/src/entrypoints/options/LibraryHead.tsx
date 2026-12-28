import { Button } from "@repo/ui/components/button";
import { Popover, PopoverContent, PopoverTrigger } from "@repo/ui/components/popover";
import { TableHead } from "@repo/ui/components/table";
import { cn } from "@repo/ui/lib/utils";
import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, ListFilterIcon } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { t } from "@/lib/i18n";
import {
  DIRECTIONS,
  FavoriteChoice,
  type FilterProps,
  type Leave,
  MenuButton,
  RatingChoices,
  SiteChoices,
  SORT_LABELS,
  StateChoices,
  TagChoices,
} from "./FilterChoices";
import type { Sort, SortKey } from "./library-view";

/** Headers of the library table: each one opens the sort and the filter of its column. */

export interface HeadProps extends FilterProps {
  /** The works of all the types are displayed: each one tells its own. */
  showType: boolean;
}

/** The cells between the checkbox and the buttons of the rows. */
export function LibraryHead(props: HeadProps) {
  const { filters } = props;
  return (
    <>
      <ColumnHead {...props} label={t("optColWork")} by="title" filtered={filters.favorites}>
        <FavoriteChoice {...props} />
      </ColumnHead>
      {props.showType && <TableHead className="w-22">{t("type")}</TableHead>}
      <ColumnHead
        {...props}
        label={t("optColState")}
        by="state"
        className="w-26"
        filtered={filters.groups.length > 0}
      >
        <StateChoices {...props} />
      </ColumnHead>
      <ColumnHead {...props} label={t("optColProgress")} by="progress" className="w-32" />
      <ColumnHead
        {...props}
        label={t("rating")}
        by="rating"
        className="w-36"
        filtered={filters.rating !== null || filters.unrated}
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
        <SiteChoices {...props} />
      </ColumnHead>
      <ColumnHead {...props} label={t("optColLast")} by="lastRead" className="w-40" />
    </>
  );
}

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
