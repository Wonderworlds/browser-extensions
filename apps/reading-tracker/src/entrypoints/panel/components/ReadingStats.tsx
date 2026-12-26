import { Button } from "@repo/ui/components/button";
import { Progress } from "@repo/ui/components/progress";
import { RotateCcwIcon, SquareIcon } from "lucide-react";
import { progressPercent, reachPercent } from "@/components/work-text";
import { t } from "@/lib/i18n";
import type { Work } from "@/lib/model";
import { currentRead, maxRead, rereadOf } from "@/lib/progress";
import { timeAgo } from "../lib/time";
import { usePanel } from "../lib/use-panel";

/** Last chapter read and furthest one: they only differ while the work is read again. */
export function ReadingStats({ work }: { work: Work }) {
  const { actions } = usePanel();
  const again = rereadOf(work) !== null;
  const percent = progressPercent(work);
  const max = maxRead(work);

  const change = async (chapter: number | null) => {
    const undo = await actions.run({ type: "reread", id: work.id, chapter });
    if (undo) {
      actions.notify(t(chapter === null ? "sheetRereadStopped" : "sheetRereadStarted"), undo);
    }
  };

  return (
    <section
      aria-label={t("sheetReading")}
      className="flex flex-col gap-3 rounded-lg bg-muted/60 p-3"
    >
      <dl className="grid grid-cols-2 gap-3">
        <Stat
          label={t("sheetLastRead")}
          chapter={currentRead(work)}
          detail={work.lastReadAt === null ? null : timeAgo(work.lastReadAt, Date.now())}
        />
        <Stat
          label={t("sheetMaxRead")}
          chapter={max}
          detail={work.total === null ? null : t("sheetOutOf", [String(work.total)])}
        />
      </dl>
      {percent !== null && (
        <Progress
          aria-hidden="true"
          value={percent}
          reach={reachPercent(work) ?? percent}
          tone={percent === 100 ? "success" : "default"}
          className="h-1.5 bg-background"
        />
      )}
      {max > 0 && (
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => void change(again ? null : 0)}
        >
          {again ? <SquareIcon /> : <RotateCcwIcon />}
          {t(again ? "sheetRereadStop" : "sheetRereadStart")}
        </Button>
      )}
    </section>
  );
}

function Stat({
  label,
  chapter,
  detail,
}: {
  label: string;
  chapter: number;
  detail: string | null;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="font-semibold text-sm">
        {chapter > 0 ? t("workLineChapter", [String(chapter)]) : t("sheetNothingRead")}
        {chapter > 0 && detail && (
          <span className="block font-normal text-muted-foreground text-xs">{detail}</span>
        )}
      </dd>
    </div>
  );
}
