import { Progress } from "@repo/ui/components/progress";
import { WorkCover } from "@/components/WorkCover";
import { chapterLine, progressLine, progressPercent, reachPercent } from "@/components/work-text";
import { t } from "@/lib/i18n";
import type { Work } from "@/lib/model";
import { maxRead, rereadOf } from "@/lib/progress";
import type { TabState } from "@/lib/tab-state";
import { usePanel } from "../lib/use-panel";

/** Where the page is in the work, ahead of what is saved. A missing chapter counts for nothing. */
export function liveLine(work: Work, { chapter, page, pages, analysis }: TabState): string {
  if (chapter === null || analysis?.missing) {
    return progressLine(work);
  }
  const line =
    pages === 0 && work.total !== null
      ? t("workLineChapterOf", [String(chapter), String(work.total)])
      : chapterLine(chapter, page, pages);
  return rereadOf(work) ? t("workLineAgain", [line, String(maxRead(work))]) : line;
}

export function WorkProgress({ work, className }: { work: Work; className?: string }) {
  const percent = progressPercent(work);
  return (
    percent !== null && (
      <Progress
        aria-hidden="true"
        value={percent}
        reach={reachPercent(work) ?? percent}
        tone={percent === 100 ? "success" : "default"}
        {...(className ? { className } : {})}
      />
    )
  );
}

/** The work that the page displays. Opens its sheet. */
export function CurrentCard({ work, tab }: { work: Work; tab: TabState }) {
  const { go } = usePanel();
  return (
    <button
      type="button"
      aria-label={t("panelShowWork", [work.title])}
      onClick={() => go({ kind: "work", workId: work.id })}
      className="flex shrink-0 cursor-pointer items-center gap-3 border-b bg-muted/60 px-4 py-2.5 text-left outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
    >
      <WorkCover title={work.title} cover={work.cover} className="h-14 w-10" />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-muted-foreground text-xs">{t("panelNow")}</span>
        <span className="truncate font-semibold text-sm">{work.title}</span>
        <span className="truncate text-muted-foreground text-xs">{liveLine(work, tab)}</span>
        <WorkProgress work={work} />
      </span>
    </button>
  );
}
