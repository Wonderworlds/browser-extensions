import { Button } from "@repo/ui/components/button";
import { Progress } from "@repo/ui/components/progress";
import { cn } from "@repo/ui/lib/utils";
import { PlayIcon } from "lucide-react";
import type { MouseEvent } from "react";
import { ratingNumber, StarRating, useRatingDraft } from "@/components/StarRating";
import { progressPercent, reachPercent } from "@/components/work-text";
import { openProps } from "@/entrypoints/toast/open-props";
import { getLanguage, plural, t } from "@/lib/i18n";
import type { Library, Work } from "@/lib/model";
import { countRead, maxRead, rereadOf, resumeTarget } from "@/lib/progress";
import { openWork, runCommand } from "./actions";
import { readShare, relativeDay } from "./library-view";

/** What the rows and the cards of the library have in common. */

const SHOWN_TAGS = 2;

export interface Names {
  sites: ReadonlyMap<string, string>;
  sagas: ReadonlyMap<string, string>;
  tags: ReadonlyMap<string, string>;
  types: ReadonlyMap<string | null, string>;
}

export const namesOf = (library: Library): Names => ({
  sites: new Map(library.sites.map((site) => [site.id, site.name])),
  sagas: new Map(library.sagas.map((saga) => [saga.id, saga.title])),
  tags: new Map(library.tags.map((tag) => [tag.value, tag.label])),
  types: new Map(library.types.map((type) => [type.id, type.name])),
});

/** Clicks on the controls of a row or a card, or that end the selection of a text, do not open it. */
export function isOwnClick({ target }: MouseEvent): boolean {
  const control = target instanceof Element && target.closest("button, a, input, [data-control]");
  return Boolean(control) || getSelection()?.type === "Range";
}

/** Placed by `className`: shown under the mouse or with the keyboard, always on a touch screen. */
export function ResumeButton({ work, className }: { work: Work; className: string }) {
  const target = resumeTarget(work);
  return (
    target && (
      <Button
        asChild
        size="icon-sm"
        className={cn(
          "absolute opacity-0 shadow-md transition-opacity focus-visible:opacity-100 group-hover/resume:opacity-100 motion-reduce:transition-none [@media(hover:none)]:opacity-100",
          className,
        )}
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

/** `inSaga`: displayed under the name of its saga, the volume is enough. */
function sagaText({ saga }: Work, sagas: Names["sagas"], inSaga: boolean): string | null {
  const title = saga && sagas.get(saga.id);
  if (!saga || !title) {
    return null;
  }
  if (inSaga) {
    return saga.volume === null ? null : t("panelVolume", String(saga.volume));
  }
  return saga.volume === null ? title : t("optSagaVolume", [title, String(saga.volume)]);
}

/** Stars to rate with; `number`: and the rating in digits. */
export function Rating({ work, number = true }: { work: Work; number?: boolean }) {
  const slider = useRatingDraft(work.rating, (rating) =>
    runCommand({ type: "editWork", id: work.id, patch: { rating } }),
  );
  return (
    <div data-control="" className="flex w-fit cursor-default items-center gap-1.5">
      <StarRating {...slider} size="sm" label={t("ratingOf", work.title)} />
      {number && (
        <span aria-hidden="true" className="font-semibold tabular-nums">
          {slider.rating !== null && ratingNumber(slider.rating)}
        </span>
      )}
    </div>
  );
}

/** Type if given, authors and saga, on one line. */
export function DetailLine({
  work,
  names,
  type,
  inSaga = false,
}: {
  work: Work;
  names: Names;
  type?: string | undefined;
  inSaga?: boolean;
}) {
  const line = [type, work.authors?.join(", "), sagaText(work, names.sagas, inSaga)]
    .filter(Boolean)
    .join(" · ");
  return line ? (
    <span title={line} className="block truncate text-muted-foreground text-xs">
      {line}
    </span>
  ) : null;
}

/** "10 of 42", or where the user is when they read again. */
export function progressText(work: Work): string {
  const again = rereadOf(work);
  if (again) {
    return t("optProgressAgain", [String(again.chapter), String(maxRead(work))]);
  }
  const read = countRead(work);
  return work.total === null
    ? plural(read, t("optProgressOne", String(read)), t("optProgressMany", String(read)))
    : t("optProgress", [String(read), String(work.total)]);
}

/** Bar of the chapters read; `empty`: also when the length of the work is unknown. */
export function ProgressBar({ work, empty = false }: { work: Work; empty?: boolean }) {
  const again = rereadOf(work) !== null;
  const share = readShare(work);
  const percent = (again ? progressPercent(work) : share && share * 100) ?? (empty ? 0 : null);
  return (
    percent !== null && (
      <Progress
        aria-hidden="true"
        value={percent}
        reach={again ? (reachPercent(work) ?? percent) : percent}
        tone={percent === 100 ? "success" : "default"}
      />
    )
  );
}

export function LastRead({ at }: { at: number | null }) {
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

export function RowTags({ work, labels }: { work: Work; labels: Names["tags"] }) {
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
