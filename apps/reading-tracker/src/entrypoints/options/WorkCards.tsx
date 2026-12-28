import { Button } from "@repo/ui/components/button";
import { Checkbox } from "@repo/ui/components/checkbox";
import { cn } from "@repo/ui/lib/utils";
import { ChevronDownIcon, ChevronRightIcon, PlayIcon } from "lucide-react";
import { memo, type RefCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { FavoriteButton } from "@/components/FavoriteButton";
import { WorkCover } from "@/components/WorkCover";
import { groupLabel } from "@/components/work-text";
import { openProps } from "@/entrypoints/toast/open-props";
import { plural, t } from "@/lib/i18n";
import type { Library, Work } from "@/lib/model";
import { groupOf, resumeTarget } from "@/lib/progress";
import { openWork, runCommand } from "./actions";
import { toggle } from "./library-view";
import { type Page, type Section, sagaResume } from "./saga-sections";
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

interface CardActions {
  select: (id: string) => void;
  open: (id: string) => void;
}

/** One page of the library as cards, in one section per saga when they are grouped. */
export function WorkCards({
  ref,
  library,
  page,
  pageNumber,
  grouped,
  showType,
  columns,
  openId,
  onOpen,
  selected,
  onSelect,
}: {
  ref: RefCallback<HTMLElement>;
  library: Library;
  page: Page;
  pageNumber: number;
  /** The works without a saga have a title too. */
  grouped: boolean;
  showType: boolean;
  columns: number;
  /** The open work. */
  openId: string | null;
  onOpen: (id: string | null) => void;
  selected: readonly string[];
  onSelect: (selection: ReadonlySet<string>) => void;
}) {
  const names = useMemo(() => namesOf(library), [library]);
  const chosen = useMemo(() => new Set(selected), [selected]);
  /** Sagas whose works are hidden; "" for the works without one. */
  const [folded, setFolded] = useState<readonly string[]>([]);

  // Always the last callbacks, in an object that never changes: cards are only drawn when needed.
  const latest = useRef({ selected, onSelect, openId, onOpen });
  latest.current = { selected, onSelect, openId, onOpen };
  const actions = useMemo<CardActions>(
    () => ({
      select: (id) => latest.current.onSelect(new Set(toggle(latest.current.selected, id))),
      open: (id) => latest.current.onOpen(latest.current.openId === id ? null : id),
    }),
    [],
  );

  const top = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another page is read from its top
  useEffect(() => {
    top.current?.parentElement?.scrollTo?.({ top: 0 });
  }, [pageNumber]);

  return (
    <section
      ref={ref}
      aria-label={t("optLibrary")}
      className="relative min-h-0 overflow-y-auto [scrollbar-color:var(--input)_transparent] [scrollbar-width:thin]"
    >
      <div ref={top} className="flex flex-col gap-4 p-1 pb-4">
        {page.map((section) => {
          const key = section.saga?.id ?? "";
          const open = !grouped || !folded.includes(key);
          const cards = open && (
            // Dense: the next cards fill the row of the open one, above its details.
            <ul
              className="grid grid-flow-row-dense gap-3"
              style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
            >
              {section.works.map((work) => (
                <WorkCard
                  key={work.id}
                  work={work}
                  names={names}
                  type={showType ? names.types.get(work.typeId) : undefined}
                  inSaga={section.saga !== null}
                  selected={chosen.has(work.id)}
                  selecting={chosen.size > 0}
                  library={work.id === openId ? library : null}
                  actions={actions}
                />
              ))}
            </ul>
          );
          return grouped ? (
            <SagaSection
              key={key}
              section={section}
              open={open}
              onToggle={() => setFolded(toggle(folded, key))}
            >
              {cards}
            </SagaSection>
          ) : (
            <div key={key}>{cards}</div>
          );
        })}
      </div>
    </section>
  );
}

function SagaSection({
  section: { saga, works, total },
  open,
  onToggle,
  children,
}: {
  section: Section;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  const id = useId();
  const next = saga && sagaResume(works);
  const target = next && resumeTarget(next);
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;
  const count = String(works.length);
  return (
    <section aria-labelledby={id}>
      <div className="mb-1.5 flex items-center gap-2.5">
        <h2 id={id} className="min-w-0">
          <Button
            variant="ghost"
            aria-expanded={open}
            className="max-w-full gap-2 px-1.5 has-[>svg]:px-1.5"
            onClick={onToggle}
          >
            <Chevron aria-hidden="true" />
            <span className="truncate font-semibold text-base">
              {saga ? saga.title : t("optNoSaga")}
            </span>{" "}
            <span className="font-normal text-muted-foreground text-xs">
              {works.length < total
                ? t("optWorksFiltered", [count, String(total)])
                : plural(works.length, t("optWorksOne", count), t("optWorksMany", count))}
            </span>
          </Button>
        </h2>
        <span aria-hidden="true" className="h-px min-w-4 flex-1 bg-border" />
        {next && target && (
          <Button asChild variant="outline" size="sm" className="max-w-1/2">
            <a href={target.url} {...openProps((behind) => void openWork(next.id, behind))}>
              <PlayIcon aria-hidden="true" />
              <span className="truncate">{t("optResume", next.title)}</span>
            </a>
          </Button>
        )}
      </div>
      {children}
    </section>
  );
}

const WorkCard = memo(function WorkCard({
  work,
  names,
  type,
  inSaga,
  selected,
  selecting,
  library,
  actions,
}: {
  work: Work;
  names: Names;
  type: string | undefined;
  inSaga: boolean;
  selected: boolean;
  /** Works are being selected: every card shows its checkbox. */
  selecting: boolean;
  /** Only given to the open card: the others do not depend on it. */
  library: Library | null;
  actions: CardActions;
}) {
  const open = library !== null;
  return (
    <>
      <li className="@container min-w-0">
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: with the keyboard, the title is a button */}
        {/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: same */}
        <article
          data-selected={selected || undefined}
          className={cn(
            "group/resume flex h-full cursor-pointer gap-3 rounded-xl border bg-card p-2.5 transition-colors hover:border-input",
            open && "border-ring",
            selected && "border-primary ring-1 ring-primary",
          )}
          onClick={(event) => {
            if (!isOwnClick(event)) {
              actions.open(work.id);
            }
          }}
        >
          <div className="relative h-fit shrink-0">
            <WorkCover
              title={work.title}
              cover={work.cover}
              className="@max-[270px]:h-26 @min-[400px]:h-40 h-31 @max-[270px]:w-[62px] @min-[400px]:w-28 w-[82px] rounded-lg"
            />
            <span
              data-control=""
              className={cn(
                "absolute top-1 left-1 flex size-7 items-center justify-center rounded-md bg-background/80 transition-opacity motion-reduce:transition-none",
                !selecting &&
                  "opacity-0 group-focus-within/resume:opacity-100 group-hover/resume:opacity-100 [@media(hover:none)]:opacity-100",
              )}
            >
              <Checkbox
                className="border-foreground/60"
                aria-label={t("optSelectOne", work.title)}
                checked={selected}
                onCheckedChange={() => actions.select(work.id)}
              />
            </span>
            <ResumeButton work={work} className="right-1.5 bottom-1.5 rounded-full" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-start gap-1">
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  aria-expanded={open}
                  title={work.title}
                  className="block max-w-full cursor-pointer truncate rounded-sm text-left font-semibold text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  onClick={() => actions.open(work.id)}
                >
                  {work.title}
                </button>
                <DetailLine work={work} names={names} type={type} inSaga={inSaga} />
              </div>
              <div className="-mt-1.5 -mr-1.5">
                <FavoriteButton
                  work={work}
                  onChange={(favorite) =>
                    void runCommand({ type: "editWork", id: work.id, patch: { favorite } })
                  }
                />
              </div>
            </div>
            <div className="mt-1.5 mb-1 flex justify-between gap-2 text-xs">
              <span className="truncate">{groupLabel(groupOf(work))}</span>
              <span className="shrink-0 text-muted-foreground">{progressText(work)}</span>
            </div>
            <ProgressBar work={work} empty />
            <div className="mt-1.5 min-h-4 [&>span]:line-clamp-1">
              <RowTags work={work} labels={names.tags} />
            </div>
            <div className="mt-auto flex items-center justify-between gap-2">
              <Rating work={work} number={false} />
              <span className="@max-[270px]:hidden truncate text-muted-foreground text-xs">
                <LastRead at={work.lastReadAt} />
              </span>
            </div>
          </div>
        </article>
      </li>
      {library && (
        <li className="col-span-full rounded-xl border bg-muted/40 px-5 pt-4 pb-3.5">
          <WorkDetails work={work} library={library} />
        </li>
      )}
    </>
  );
});
