import { Button } from "@repo/ui/components/button";
import { Progress } from "@repo/ui/components/progress";
import { WorkCover } from "@/components/WorkCover";
import {
  chapterLine,
  progressLine,
  progressPercent,
  reachPercent,
  resumeLabel,
} from "@/components/work-text";
import { t } from "@/lib/i18n";
import type { Library, Work } from "@/lib/model";
import { maxRead, rereadOf } from "@/lib/progress";
import type { TabState } from "@/lib/tab-state";
import { timeAgo } from "../lib/time";
import { lastReadWork, siteNamesOf } from "../lib/units";
import { usePanel } from "../lib/use-panel";
import { OpenButton } from "./OpenButton";

export interface CurrentWork {
  work: Work;
  /** Displayed by the page, or only the last one read. */
  live: boolean;
}

export function currentWork(library: Library, tab: TabState): CurrentWork | null {
  const shown = tab.workId === null ? undefined : library.works[tab.workId];
  if (shown) {
    return { work: shown, live: true };
  }
  const last = lastReadWork(library);
  return last && { work: last, live: false };
}

function liveLine(work: Work, { chapter, page, pages }: TabState): string {
  if (chapter === null) {
    return progressLine(work);
  }
  const line =
    pages === 0 && work.total !== null
      ? t("workLineChapterOf", [String(chapter), String(work.total)])
      : chapterLine(chapter, page, pages);
  return rereadOf(work) ? t("workLineAgain", [line, String(maxRead(work))]) : line;
}

/** "You are reading", or the last reading with a button to resume it. */
export function CurrentCard({ current, tab }: { current: CurrentWork; tab: TabState }) {
  const { go } = usePanel();
  const { work, live } = current;
  const resume = live ? null : resumeLabel(work);
  const percent = progressPercent(work);
  const heading = live
    ? t("panelNow")
    : work.lastReadAt === null
      ? t("panelLast")
      : t("panelLastWhen", [timeAgo(work.lastReadAt, Date.now())]);
  return (
    <section className="flex flex-col gap-2.5 rounded-lg bg-muted/60 p-3">
      <button
        type="button"
        aria-label={t("panelShowWork", [work.title])}
        onClick={() => go({ kind: "work", workId: work.id })}
        className="flex cursor-pointer items-center gap-3 rounded-md text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <WorkCover title={work.title} cover={work.cover} />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-muted-foreground text-xs">{heading}</span>
          <span className="line-clamp-2 font-semibold text-sm">{work.title}</span>
          <span className="text-muted-foreground text-xs">
            {live ? liveLine(work, tab) : progressLine(work)}
          </span>
          {percent !== null && (
            <Progress
              aria-hidden="true"
              value={percent}
              reach={reachPercent(work) ?? percent}
              tone={percent === 100 ? "success" : "default"}
            />
          )}
        </span>
      </button>
      {resume !== null && (
        <OpenButton workId={work.id} className="w-full">
          {resume}
        </OpenButton>
      )}
    </section>
  );
}

/** The page says that the chapter does not exist: other sites of the work, or a new try. */
export function MissingCard({
  library,
  work,
  tab,
}: {
  library: Library;
  work: Work;
  tab: TabState;
}) {
  const names = siteNamesOf(library);
  const other = work.sources.find(
    (source) => source.siteId !== tab.siteId && names.has(source.siteId),
  );
  const host = tab.analysis ? new URL(tab.analysis.url).host : "";
  return (
    <section role="status" className="flex flex-col gap-2.5 rounded-lg bg-warning-muted p-3">
      <div className="flex flex-col gap-1">
        <p className="font-semibold text-sm">
          {t("panelMissing", [names.get(tab.siteId ?? "") ?? host])}
        </p>
        <p className="text-muted-foreground text-xs">
          {t("panelMissingKept", [progressLine(work)])}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {other && (
          <OpenButton workId={work.id} siteId={other.siteId} size="sm">
            {t("panelMissingOpen", [names.get(other.siteId) ?? ""])}
          </OpenButton>
        )}
        <OpenButton
          workId={work.id}
          {...(tab.siteId === null ? {} : { siteId: tab.siteId })}
          size="sm"
          variant="outline"
        >
          {t("panelRetry")}
        </OpenButton>
      </div>
    </section>
  );
}

/** Title of the unknown work displayed by the page, when it can be followed. */
export function unknownWorkTitle(library: Library, tab: TabState): string | null {
  const { analysis, siteId } = tab;
  if (!analysis?.title || !analysis.key || analysis.kind === "other" || tab.workId || !siteId) {
    return null;
  }
  const refused = library.ignored.some(
    (item) => item.siteId === siteId && item.key === analysis.key,
  );
  return refused || analysis.missing ? null : analysis.title;
}

/** Discreet offer: the question itself is asked by the toast, in the page. */
export function UnknownWorkRow({ title }: { title: string }) {
  const { actions } = usePanel();
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="min-w-0 flex-1 truncate text-muted-foreground" title={title}>
        {t("panelPageOpen", [title])}
      </span>
      <Button
        variant="outline"
        size="sm"
        onClick={() => void actions.showInPage({ kind: "newWork" })}
      >
        {t("panelFollow")}
      </Button>
    </div>
  );
}
