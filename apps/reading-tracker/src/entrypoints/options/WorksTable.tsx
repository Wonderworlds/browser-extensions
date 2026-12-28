import { Button } from "@repo/ui/components/button";
import { Checkbox } from "@repo/ui/components/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@repo/ui/components/table";
import { cn } from "@repo/ui/lib/utils";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { memo, useEffect, useMemo, useRef } from "react";
import { FavoriteButton } from "@/components/FavoriteButton";
import { WorkCover } from "@/components/WorkCover";
import { groupLabel } from "@/components/work-text";
import { t } from "@/lib/i18n";
import type { Library, Work } from "@/lib/model";
import { groupOf } from "@/lib/progress";
import type { GroupBy } from "@/lib/storage";
import { runCommand } from "./actions";
import { type HeadProps, LibraryHead } from "./LibraryHead";
import { PAGE_SIZE, sitesOf, toggle } from "./library-view";
import { SectionResume, SectionToggle, sectionTitle } from "./SectionHead";
import { TriStateCheckbox } from "./TriStateCheckbox";
import { WorkDetails } from "./WorkDetails";
import {
  DetailLine,
  isOwnClick,
  LastRead,
  type Names,
  namesOf,
  ProgressBar,
  progressText,
  Rating,
  ResumeButton,
  RowTags,
} from "./work-cells";
import { type Page, type Place, type Section, worksOfPage } from "./work-sections";

interface RowActions {
  select: (id: string) => void;
  expand: (id: string, section: string) => void;
}

/** Checkbox, seven columns and the buttons; one more with the types. */
const COLUMNS = 9;

/** One page of the library, with a band above each saga or author when they are grouped. The headers stay when nothing matches: the filters are there. */
export function WorksTable({
  total,
  page,
  pageNumber,
  groupBy,
  folded,
  onFold,
  openAt,
  onOpen,
  selected,
  onSelect,
  ...head
}: HeadProps & {
  /** Number of works that match, on all the pages. */
  total: number;
  page: Page;
  pageNumber: number;
  groupBy: GroupBy;
  /** Sections whose works are hidden. */
  folded: readonly string[];
  onFold: (key: string) => void;
  /** The expanded work. */
  openAt: Place | null;
  onOpen: (place: Place | null) => void;
  /** Selected works, among the ones that match. */
  selected: readonly string[];
  onSelect: (selection: ReadonlySet<string>) => void;
}) {
  const { library, showType } = head;
  const names = useMemo(() => namesOf(library), [library]);
  const chosen = useMemo(() => new Set(selected), [selected]);

  // Always the last callbacks, in an object that never changes: rows are only drawn when needed.
  const latest = useRef({ selected, onSelect, openAt, onOpen });
  latest.current = { selected, onSelect, openAt, onOpen };
  const actions = useMemo<RowActions>(
    () => ({
      select: (id) => latest.current.onSelect(new Set(toggle(latest.current.selected, id))),
      expand: (id, key) => {
        const { openAt: at, onOpen: show } = latest.current;
        show(at?.id === id && at.key === key ? null : { id, key });
      },
    }),
    [],
  );

  const scroller = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another page is read from its top
  useEffect(() => {
    scroller.current?.firstElementChild?.scrollTo?.({ top: 0 });
  }, [pageNumber]);

  const grouped = groupBy !== "none";
  const start = pageNumber * PAGE_SIZE + 2;
  const shown = worksOfPage(page);
  const selection = { chosen, onSelect };
  return (
    <div
      ref={scroller}
      className="min-h-0 [&>[data-slot=table-container]]:h-full [&>[data-slot=table-container]]:overflow-y-auto [&_*]:[scrollbar-color:var(--input)_transparent] [&_*]:[scrollbar-width:thin]"
    >
      <Table
        aria-label={t("optLibrary")}
        aria-rowcount={grouped ? undefined : total + 1}
        className={cn("table-fixed", head.showType ? "min-w-[70rem]" : "min-w-[65rem]")}
      >
        <TableHeader className="sticky top-0 z-10 bg-background shadow-[inset_0_-1px_0_var(--border)]">
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-10">
              <SelectAll label={t("optSelectPage")} works={shown} {...selection} />
            </TableHead>
            <LibraryHead {...head} />
            <TableHead className="w-12">
              <span className="sr-only">{t("optColActions")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        {page.map((section) => {
          const { key } = section;
          const open = !grouped || !folded.includes(key);
          return (
            <TableBody key={key}>
              {grouped && (
                <SectionBand
                  section={section}
                  by={groupBy}
                  open={open}
                  onToggle={() => onFold(key)}
                  columns={COLUMNS + Number(showType)}
                  {...selection}
                />
              )}
              {open &&
                section.works.map((work, index) => (
                  <WorkRow
                    key={work.id}
                    work={work}
                    rowIndex={grouped ? undefined : start + index}
                    section={key}
                    inSaga={groupBy === "saga" && key !== ""}
                    names={names}
                    showType={showType}
                    selected={chosen.has(work.id)}
                    library={work.id === openAt?.id && key === openAt.key ? library : null}
                    actions={actions}
                  />
                ))}
            </TableBody>
          );
        })}
      </Table>
    </div>
  );
}

interface Selection {
  chosen: ReadonlySet<string>;
  onSelect: (selection: ReadonlySet<string>) => void;
}

/** Selects all of these works, or none of them. */
function SelectAll({
  label,
  works,
  chosen,
  onSelect,
}: Selection & { label: string; works: readonly Work[] }) {
  const count = works.filter((work) => chosen.has(work.id)).length;
  const all = count > 0 && count === works.length;
  return (
    <TriStateCheckbox
      className="block"
      aria-label={label}
      checked={all || (count > 0 && "indeterminate")}
      disabled={works.length === 0}
      onCheckedChange={() => {
        const ids = new Set(works.map((work) => work.id));
        const others = [...chosen].filter((id) => !ids.has(id));
        onSelect(new Set(all ? others : [...others, ...ids]));
      }}
    />
  );
}

/** Stays under the headers while the works are scrolled; one pixel less, or rows show between. */
function SectionBand({
  columns,
  chosen,
  onSelect,
  ...head
}: Selection & {
  section: Section;
  by: GroupBy;
  open: boolean;
  onToggle: () => void;
  /** Of the whole table. */
  columns: number;
}) {
  const { section, by } = head;
  return (
    <TableRow className="sticky top-[39px] z-5 bg-muted hover:bg-muted">
      <TableCell className="py-1">
        <SelectAll
          label={t("optSelectSection", sectionTitle(section, by))}
          works={section.works}
          chosen={chosen}
          onSelect={onSelect}
        />
      </TableCell>
      <th scope="rowgroup" colSpan={columns - 1} className="px-1 py-1 text-left font-normal">
        <div className="flex items-center justify-between gap-3">
          <SectionToggle {...head} />
          <SectionResume section={section} variant="ghost" />
        </div>
      </th>
    </TableRow>
  );
}

const WorkRow = memo(function WorkRow({
  work,
  rowIndex,
  section,
  inSaga,
  names,
  showType,
  selected,
  library,
  actions,
}: {
  work: Work;
  /** Not given when the works are grouped: the bands are rows too. */
  rowIndex: number | undefined;
  /** Key of the section that shows the row. */
  section: string;
  inSaga: boolean;
  names: Names;
  showType: boolean;
  selected: boolean;
  /** Only given to the expanded row: the others do not depend on it. */
  library: Library | null;
  actions: RowActions;
}) {
  const open = library !== null;
  return (
    <>
      <TableRow
        aria-rowindex={rowIndex}
        aria-selected={selected}
        data-state={selected ? "selected" : undefined}
        className={cn(
          "cursor-pointer data-[state=selected]:bg-muted/50 [&>td]:py-1",
          open && "border-b-0 bg-muted/40",
        )}
        onClick={(event) => {
          if (!isOwnClick(event)) {
            actions.expand(work.id, section);
          }
        }}
      >
        <TableCell data-control="" className="cursor-default">
          <Checkbox
            className="block"
            aria-label={t("optSelectOne", work.title)}
            checked={selected}
            onCheckedChange={() => actions.select(work.id)}
          />
        </TableCell>
        <TableCell className="group/resume relative [@media(hover:none)]:pr-12">
          <div className="flex min-w-0 items-center gap-2">
            <FavoriteButton
              work={work}
              onChange={(favorite) =>
                void runCommand({ type: "editWork", id: work.id, patch: { favorite } })
              }
            />
            <WorkCover title={work.title} cover={work.cover} className="h-9 w-[26px]" />
            <div className="min-w-0">
              <span title={work.title} className="block truncate font-semibold">
                {work.title}
              </span>
              <DetailLine work={work} names={names} inSaga={inSaga} />
            </div>
          </div>
          <ResumeButton work={work} className="top-1/2 right-2 -translate-y-1/2" />
        </TableCell>
        {showType && (
          <TableCell className="truncate" title={names.types.get(work.typeId)}>
            {names.types.get(work.typeId) ?? (
              <span className="text-muted-foreground">{t("typeNone")}</span>
            )}
          </TableCell>
        )}
        <TableCell>{groupLabel(groupOf(work))}</TableCell>
        <TableCell>
          <div className="flex w-28 flex-col gap-1.5">
            <span className="text-[13px]">{progressText(work)}</span>
            <ProgressBar work={work} />
          </div>
        </TableCell>
        <TableCell>
          <Rating work={work} />
        </TableCell>
        <TableCell>
          <RowTags work={work} labels={names.tags} />
        </TableCell>
        <TableCell className="break-words text-muted-foreground text-xs">
          {sitesOf(work, names.sites).join(", ")}
        </TableCell>
        <TableCell className="text-muted-foreground text-xs">
          <LastRead at={work.lastReadAt} />
        </TableCell>
        <TableCell>
          <ExpandButton work={work} open={open} onExpand={() => actions.expand(work.id, section)} />
        </TableCell>
      </TableRow>
      {library && (
        <TableRow className="bg-muted/40 hover:bg-muted/40">
          <TableCell colSpan={COLUMNS + Number(showType)} className="px-5 pt-3 pb-3.5">
            <WorkDetails work={work} library={library} />
          </TableCell>
        </TableRow>
      )}
    </>
  );
});

function ExpandButton({
  work,
  open,
  onExpand,
}: {
  work: Work;
  open: boolean;
  onExpand: () => void;
}) {
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;
  const label = t(open ? "optCollapse" : "optExpand", work.title);
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-expanded={open}
      aria-label={label}
      title={label}
      onClick={onExpand}
    >
      <Chevron />
    </Button>
  );
}
