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
import { ChevronDownIcon, ChevronUpIcon, PlayIcon, PlusIcon } from "lucide-react";
import { memo, useCallback, useMemo, useRef } from "react";
import { FavoriteButton } from "@/components/FavoriteButton";
import { ratingNumber, StarRating, useRatingDraft } from "@/components/StarRating";
import { WorkCover } from "@/components/WorkCover";
import { progressPercent, reachPercent } from "@/components/work-text";
import { openProps } from "@/entrypoints/toast/open-props";
import { getLanguage, plural, t } from "@/lib/i18n";
import type { Library, Work } from "@/lib/model";
import { countRead, groupOf, maxRead, rereadOf, resumeTarget } from "@/lib/progress";
import { openWork, runCommand } from "./actions";
import { groupLabel } from "./LibraryFilters";
import { readShare, relativeDay, type Sort, type SortKey, sitesOf } from "./library-view";
import { TriStateCheckbox } from "./TriStateCheckbox";
import { useGrowing } from "./use-growing";

const SHOWN_TAGS = 2;

interface Names {
  sites: ReadonlyMap<string, string>;
  sagas: ReadonlyMap<string, string>;
  tags: ReadonlyMap<string, string>;
}

interface RowActions {
  toggle: (id: string, on: boolean) => void;
  editTags: (id: string) => void;
  filterTag: (tag: string) => void;
}

export function WorksTable({
  works,
  library,
  sort,
  onSort,
  selected,
  onSelect,
  onEditTags,
  onFilterTag,
}: {
  works: readonly Work[];
  library: Library;
  sort: Sort;
  onSort: (by: SortKey) => void;
  /** Selected works, among the displayed ones. */
  selected: readonly string[];
  onSelect: (selection: ReadonlySet<string>) => void;
  onEditTags: (ids: readonly string[]) => void;
  onFilterTag: (tag: string) => void;
}) {
  const names = useMemo<Names>(
    () => ({
      sites: new Map(library.sites.map((site) => [site.id, site.name])),
      sagas: new Map(library.sagas.map((saga) => [saga.id, saga.title])),
      tags: new Map(library.tags.map((tag) => [tag.value, tag.label])),
    }),
    [library],
  );
  const chosen = useMemo(() => new Set(selected), [selected]);
  const { count, end } = useGrowing(works.length, `${sort.by} ${sort.direction}`);

  // Always the last callbacks, in an object that never changes: rows are only drawn when needed.
  const latest = useRef({ chosen, onSelect, onEditTags, onFilterTag });
  latest.current = { chosen, onSelect, onEditTags, onFilterTag };
  const toggle = useCallback<RowActions["toggle"]>((id, on) => {
    const next = new Set(latest.current.chosen);
    if (on) {
      next.add(id);
    } else {
      next.delete(id);
    }
    latest.current.onSelect(next);
  }, []);
  const actions = useMemo<RowActions>(
    () => ({
      toggle,
      editTags: (id) => latest.current.onEditTags([id]),
      filterTag: (tag) => latest.current.onFilterTag(tag),
    }),
    [toggle],
  );

  if (works.length === 0) {
    return null;
  }
  const allSelected = selected.length === works.length;
  const header = { sort, onSort };
  return (
    <>
      <Table
        aria-label={t("optLibrary")}
        aria-rowcount={works.length + 1}
        className="min-w-[74rem] table-fixed"
      >
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-10">
              <TriStateCheckbox
                className="block"
                aria-label={t("optSelectAll")}
                checked={allSelected || (selected.length > 0 && "indeterminate")}
                onCheckedChange={() =>
                  onSelect(new Set(allSelected ? [] : works.map((work) => work.id)))
                }
              />
            </TableHead>
            <SortableHead by="title" {...header}>
              {t("optColWork")}
            </SortableHead>
            <TableHead className="w-24">{t("optColState")}</TableHead>
            <SortableHead by="progress" className="w-36" {...header}>
              {t("optColProgress")}
            </SortableHead>
            <SortableHead by="rating" className="w-36" {...header}>
              {t("rating")}
            </SortableHead>
            <TableHead className="w-48">{t("optColTags")}</TableHead>
            <TableHead className="w-32">{t("optColSites")}</TableHead>
            <SortableHead by="lastRead" className="w-36" {...header}>
              {t("optColLast")}
            </SortableHead>
            <TableHead className="w-14">
              <span className="sr-only">{t("optColResume")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {works.slice(0, count).map((work, index) => (
            <WorkRow
              key={work.id}
              work={work}
              rowIndex={index + 2}
              names={names}
              selected={chosen.has(work.id)}
              actions={actions}
            />
          ))}
        </TableBody>
      </Table>
      <div ref={end} />
    </>
  );
}

function SortableHead({
  by,
  sort,
  onSort,
  className,
  children,
}: {
  by: SortKey;
  sort: Sort;
  onSort: (by: SortKey) => void;
  className?: string;
  children: string;
}) {
  const active = sort.by === by;
  const Icon = sort.direction === "ascending" ? ChevronUpIcon : ChevronDownIcon;
  return (
    <TableHead aria-sort={active ? sort.direction : "none"} className={className}>
      <Button
        variant="ghost"
        size="sm"
        className={active ? "-ml-2.5 px-2.5 text-foreground" : "-ml-2.5 px-2.5"}
        onClick={() => onSort(by)}
      >
        {children}
        {active && <Icon aria-hidden="true" />}
      </Button>
    </TableHead>
  );
}

const WorkRow = memo(function WorkRow({
  work,
  rowIndex,
  names,
  selected,
  actions,
}: {
  work: Work;
  rowIndex: number;
  names: Names;
  selected: boolean;
  actions: RowActions;
}) {
  const target = resumeTarget(work);
  const open = openProps((newTab) => void openWork(work.id, newTab));
  return (
    <TableRow
      aria-rowindex={rowIndex}
      aria-selected={selected}
      data-state={selected ? "selected" : undefined}
      className="data-[state=selected]:bg-muted/50"
    >
      <TableCell>
        <Checkbox
          className="block"
          aria-label={t("optSelectOne", work.title)}
          checked={selected}
          onCheckedChange={(value) => actions.toggle(work.id, value === true)}
        />
      </TableCell>
      <TableCell>
        <div className="flex min-w-0 items-center gap-2">
          <FavoriteButton
            work={work}
            onChange={(favorite) =>
              void runCommand({ type: "editWork", id: work.id, patch: { favorite } })
            }
          />
          <WorkCover title={work.title} cover={work.cover} className="h-[42px] w-[30px]" />
          <div className="min-w-0">
            {target ? (
              <a
                href={target.url}
                title={work.title}
                className="block truncate rounded-sm font-semibold outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
                {...open}
              >
                {work.title}
              </a>
            ) : (
              <span title={work.title} className="block truncate font-semibold">
                {work.title}
              </span>
            )}
            <DetailLine work={work} sagas={names.sagas} />
          </div>
        </div>
      </TableCell>
      <TableCell>{groupLabel(groupOf(work))}</TableCell>
      <TableCell>
        <WorkProgress work={work} />
      </TableCell>
      <TableCell>
        <Rating work={work} />
      </TableCell>
      <TableCell>
        <RowTags work={work} labels={names.tags} actions={actions} />
      </TableCell>
      <TableCell className="break-words text-muted-foreground text-xs">
        {sitesOf(work, names.sites).join(", ")}
      </TableCell>
      <TableCell className="text-muted-foreground text-xs">
        <LastRead at={work.lastReadAt} />
      </TableCell>
      <TableCell>
        {target && (
          <Button
            variant="secondary"
            size="icon-sm"
            aria-label={t("optResume", work.title)}
            title={t("optColResume")}
            {...open}
          >
            <PlayIcon />
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
});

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
    <div className="flex items-center gap-1.5">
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
    <div className="flex w-32 flex-col gap-1.5">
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

function RowTags({
  work,
  labels,
  actions,
}: {
  work: Work;
  labels: Names["tags"];
  actions: RowActions;
}) {
  const labelOf = (tag: string) => labels.get(tag) ?? tag;
  const more = work.tags.slice(SHOWN_TAGS).map(labelOf);
  return (
    <div className="flex items-center gap-1">
      {work.tags.slice(0, SHOWN_TAGS).map((tag) => (
        <Button
          key={tag}
          variant="secondary"
          size="xs"
          className="min-w-0 max-w-24 shrink rounded-full font-normal"
          aria-label={t("optTagFilter", labelOf(tag))}
          title={labelOf(tag)}
          onClick={() => actions.filterTag(tag)}
        >
          <span className="truncate">{labelOf(tag)}</span>
        </Button>
      ))}
      {more.length > 0 && (
        <span title={more.join(", ")} className="text-muted-foreground text-xs">
          <span aria-hidden="true">+{more.length}</span>
          <span className="sr-only">
            {t("optMoreTags", [String(more.length), more.join(", ")])}
          </span>
        </span>
      )}
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={t("optTagsOfRow", work.title)}
        title={t("optEditTags")}
        onClick={() => actions.editTags(work.id)}
      >
        <PlusIcon />
      </Button>
    </div>
  );
}
