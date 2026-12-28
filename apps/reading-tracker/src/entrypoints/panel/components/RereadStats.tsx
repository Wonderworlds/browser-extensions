import { Button } from "@repo/ui/components/button";
import { RotateCcwIcon, SquareIcon } from "lucide-react";
import { t } from "@/lib/i18n";
import type { Work } from "@/lib/model";
import { currentRead, maxRead, rereadOf } from "@/lib/progress";
import { timeAgo } from "../lib/time";
import { usePanel } from "../lib/use-panel";

/** Last chapter read and furthest one: they only differ while the work is read again. */
export function RereadStats({ work }: { work: Work }) {
  return (
    <section
      aria-label={t("sheetReading")}
      className="mt-1 flex flex-col gap-3 rounded-lg bg-muted/60 p-3"
    >
      <dl className="grid grid-cols-2 gap-3">
        <Stat
          label={t("sheetLastRead")}
          chapter={currentRead(work)}
          detail={work.lastReadAt === null ? null : timeAgo(work.lastReadAt, Date.now())}
        />
        <Stat
          label={t("sheetMaxRead")}
          chapter={maxRead(work)}
          detail={work.total === null ? null : t("sheetOutOf", [String(work.total)])}
        />
      </dl>
      <RereadButton work={work} />
    </section>
  );
}

/** Starts to read the work again from its first chapter, or stops. */
export function RereadButton({ work }: { work: Work }) {
  const { actions } = usePanel();
  const again = rereadOf(work) !== null;
  const change = async () => {
    const undo = await actions.run({ type: "reread", id: work.id, chapter: again ? null : 0 });
    if (undo) {
      actions.notify(t(again ? "sheetRereadStopped" : "sheetRereadStarted"), undo);
    }
  };
  return (
    maxRead(work) > 0 && (
      <Button variant="outline" size="sm" className="self-start" onClick={() => void change()}>
        {again ? <SquareIcon /> : <RotateCcwIcon />}
        {t(again ? "sheetRereadStop" : "sheetRereadStart")}
      </Button>
    )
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
