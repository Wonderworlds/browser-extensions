import { Button } from "@repo/ui/components/button";
import { Checkbox } from "@repo/ui/components/checkbox";
import { Progress } from "@repo/ui/components/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@repo/ui/components/table";
import { cn } from "@repo/ui/lib/utils";
import { ChevronDownIcon, ChevronRightIcon, PlayIcon } from "lucide-react";
import { type MouseEvent, memo, useEffect, useMemo, useRef } from "react";
import { FavoriteButton } from "@/components/FavoriteButton";
import { ratingNumber, StarRating, useRatingDraft } from "@/components/StarRating";
import { WorkCover } from "@/components/WorkCover";
import { groupLabel, progressPercent, reachPercent } from "@/components/work-text";
import { openProps } from "@/entrypoints/toast/open-props";
import { getLanguage, plural, t } from "@/lib/i18n";
import type { Library, Work } from "@/lib/model";
import { countRead, groupOf, maxRead, rereadOf, resumeTarget } from "@/lib/progress";
import { openWork, runCommand } from "./actions";
import { type HeadProps, LibraryHead } from "./LibraryHead";
import { PAGE_SIZE, readShare, relativeDay, sitesOf, toggle } from "./library-view";
import { TriStateCheckbox } from "./TriStateCheckbox";
import { WorkDetails } from "./WorkDetails";

const SHOWN_TAGS = 2;

interface Names {
  sites: ReadonlyMap<string, string>;
  sagas: ReadonlyMap<string, string>;
  tags: ReadonlyMap<string, string>;
  types: ReadonlyMap<string | null, string>;
}

interface RowActions {
  select: (id: string) => void;
  expand: (id: string) => void;
}

/** Checkbox, seven columns and the buttons; one more with the types. */
const COLUMNS = 9;

/** One page of the library. The headers stay when nothing matches: the filters are there. */
export function WorksTable({
  works,
  page,
  openId,
  onOpen,
  selected,
  onSelect,
  ...head
}: HeadProps & {
  /** All the works that match, in order. */
  works: readonly Work[];
  page: number;
  /** The expanded work. */
  openId: string | null;
  onOpen: (id: string | null) => void;
  /** Selected works, among the ones that match. */
  selected: readonly string[];
  onSelect: (selection: ReadonlySet<string>) => void;
}) {
  const { library, showType } = head;
  const names = useMemo<Names>(
    () => ({
      sites: new Map(library.sites.map((site) => [site.id, site.name])),
      sagas: new Map(library.sagas.map((saga) => [saga.id, saga.title])),
      tags: new Map(library.tags.map((tag) => [tag.value, tag.label])),
      types: new Map(library.types.map((type) => [type.id, type.name])),
    }),
    [library],
  );
  const chosen = useMemo(() => new Set(selected), [selected]);

  // Always the last callbacks, in an object that never changes: rows are only drawn when needed.
  const latest = useRef({ selected, onSelect, openId, onOpen });
  latest.current = { selected, onSelect, openId, onOpen };
  const actions = useMemo<RowActions>(
    () => ({
      select: (id) => latest.current.onSelect(new Set(toggle(latest.current.selected, id))),
      expand: (id) => latest.current.onOpen(latest.current.openId === id ? null : id),
    }),
    [],
  );

  const scroller = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another page is read from its top
  useEffect(() => {
    scroller.current?.firstElementChild?.scrollTo?.({ top: 0 });
  }, [page]);

  const start = page * PAGE_SIZE;
  const shown = works.slice(start, start + PAGE_SIZE);
  const here = shown.filter((work) => chosen.has(work.id)).length;
  const all = here > 0 && here === shown.length;
  const selectPage = () => {
    const next = new Set(selected);
    for (const { id } of shown) {
      if (all) {
        next.delete(id);
      } else {
        next.add(id);
      }
    }
    onSelect(next);
  };
  return (
    <div
      ref={scroller}
      className="min-h-0 [&>[data-slot=table-container]]:h-full [&>[data-slot=table-container]]:overflow-y-auto [&_*]:[scrollbar-color:var(--input)_transparent] [&_*]:[scrollbar-width:thin]"
    >
      <Table
        aria-label={t("optLibrary")}
        aria-rowcount={works.length + 1}
        className={cn("table-fixed", head.showType ? "min-w-[70rem]" : "min-w-[65rem]")}
      >
        <TableHeader className="sticky top-0 z-10 bg-background shadow-[inset_0_-1px_0_var(--border)]">
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-10">
              <TriStateCheckbox
                className="block"
                aria-label={t("optSelectPage")}
                checked={all || (here > 0 && "indeterminate")}
                disabled={shown.length === 0}
                onCheckedChange={selectPage}
              />
            </TableHead>
            <LibraryHead {...head} />
            <TableHead className="w-12">
              <span className="sr-only">{t("optColActions")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.map((work, index) => (
            <WorkRow
              key={work.id}
              work={work}
              rowIndex={start + index + 2}
              names={names}
              showType={showType}
              selected={chosen.has(work.id)}
              library={work.id === openId ? library : null}
              actions={actions}
            />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Clicks on the controls of a row, or that end the selection of a text, do not expand it. */
function isOwnClick({ target }: MouseEvent): boolean {
  const control = target instanceof Element && target.closest("button, a, input, [data-control]");
  return Boolean(control) || getSelection()?.type === "Range";
}

const WorkRow = memo(function WorkRow({
  work,
  rowIndex,
  names,
  showType,
  selected,
  library,
  actions,
}: {
  work: Work;
  rowIndex: number;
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
            actions.expand(work.id);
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
        <TableCell className="group/name relative [@media(hover:none)]:pr-12">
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
              <DetailLine work={work} sagas={names.sagas} />
            </div>
          </div>
          <ResumeButton work={work} />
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
          <WorkProgress work={work} />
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
          <ExpandButton work={work} open={open} onExpand={() => actions.expand(work.id)} />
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

/** Over the end of the name: shown under the mouse or with the keyboard, always on a touch screen. */
function ResumeButton({ work }: { work: Work }) {
  const target = resumeTarget(work);
  return (
    target && (
      <Button
        asChild
        size="icon-sm"
        className="absolute top-1/2 right-2 -translate-y-1/2 opacity-0 shadow-md transition-opacity focus-visible:opacity-100 group-hover/name:opacity-100 motion-reduce:transition-none [@media(hover:none)]:opacity-100"
      >
        <a
          href={target.url}
          aria-label={t("optResume", work.title)}
          title={t("optColResume")}
          {...openProps((behind) => void openWork(work.id, behind))}
        >
          <PlayIcon />
        </a>
      </Button>
    )
  );
}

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

function sagaText({ saga }: Work, sagas: Names["sagas"]): string | null {
  const title = saga && sagas.get(saga.id);
  if (!saga || !title) {
    return null;
  }
  return saga.volume === null ? title : t("optSagaVolume", [title, String(saga.volume)]);
}

function Rating({ work }: { work: Work }) {
  const slider = useRatingDraft(work.rating, (rating) =>
    runCommand({ type: "editWork", id: work.id, patch: { rating } }),
  );
  return (
    <div data-control="" className="flex w-fit cursor-default items-center gap-1.5">
      <StarRating {...slider} size="sm" label={t("ratingOf", work.title)} />
      <span aria-hidden="true" className="font-semibold tabular-nums">
        {slider.rating !== null && ratingNumber(slider.rating)}
      </span>
    </div>
  );
}

/** Authors and saga, on one line. */
function DetailLine({ work, sagas }: { work: Work; sagas: Names["sagas"] }) {
  const line = [work.authors?.join(", "), sagaText(work, sagas)].filter(Boolean).join(" · ");
  return line ? (
    <span title={line} className="block truncate text-muted-foreground text-xs">
      {line}
    </span>
  ) : null;
}

function WorkProgress({ work }: { work: Work }) {
  const read = countRead(work);
  const share = readShare(work);
  const again = rereadOf(work);
  const counted =
    work.total === null
      ? plural(read, t("optProgressOne", String(read)), t("optProgressMany", String(read)))
      : t("optProgress", [String(read), String(work.total)]);
  const text = again
    ? t("optProgressAgain", [String(again.chapter), String(maxRead(work))])
    : counted;
  const percent = again ? progressPercent(work) : share && share * 100;
  return (
    <div className="flex w-28 flex-col gap-1.5">
      <span className="text-[13px]">{text}</span>
      {percent !== null && (
        <Progress
          aria-hidden="true"
          value={percent}
          reach={again ? (reachPercent(work) ?? percent) : percent}
          tone={percent === 100 ? "success" : "default"}
        />
      )}
    </div>
  );
}

function LastRead({ at }: { at: number | null }) {
  if (at === null) {
    return t("optNever");
  }
  const language = getLanguage();
  const date = new Date(at);
  return (
    <time dateTime={date.toISOString()} title={date.toLocaleString(language)}>
      {relativeDay(at, Date.now(), language)}
    </time>
  );
}

function RowTags({ work, labels }: { work: Work; labels: Names["tags"] }) {
  const names = work.tags.map((tag) => labels.get(tag) ?? tag);
  const more = names.slice(SHOWN_TAGS);
  return (
    <span title={names.join(", ")} className="line-clamp-2 break-words text-xs">
      {names.slice(0, SHOWN_TAGS).join(", ")}
      {more.length > 0 && (
        <span className="text-muted-foreground">
          <span aria-hidden="true"> +{more.length}</span>
          <span className="sr-only">
            {t("optMoreTags", [String(more.length), more.join(", ")])}
          </span>
        </span>
      )}
    </span>
  );
}
