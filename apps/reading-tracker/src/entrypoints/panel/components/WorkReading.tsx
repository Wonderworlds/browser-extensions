import { useState } from "react";
import { ChoiceButtons } from "@/components/ChoiceButtons";
import { Fold } from "@/components/Fold";
import {
  countLine,
  progressLine,
  progressPercent,
  resumeLabel,
  STATE_KEYS,
} from "@/components/work-text";
import { toggle } from "@/entrypoints/options/library-view";
import { t } from "@/lib/i18n";
import { WORK_STATES, type Work } from "@/lib/model";
import { rereadOf } from "@/lib/progress";
import type { TabState } from "@/lib/tab-state";
import { usePanel } from "../lib/use-panel";
import { ChapterList } from "./ChapterList";
import { liveLine, WorkProgress } from "./CurrentCard";
import { NoteField } from "./NoteField";
import { OpenButton } from "./OpenButton";
import { RatingField } from "./RatingField";
import { RereadButton, RereadStats } from "./RereadStats";

/** What changes while the work is read: progress, rating, state, comment, chapters. */
export function WorkReading({ work, tab, live }: { work: Work; tab: TabState; live: boolean }) {
  const { actions } = usePanel();
  const [open, setOpen] = useState<readonly string[]>([]);
  const fold = (name: string) => ({
    open: open.includes(name),
    onToggle: () => setOpen(toggle(open, name)),
  });
  const percent = progressPercent(work);
  const resume = live ? null : resumeLabel(work);
  return (
    <>
      <div className="flex flex-col gap-2">
        <p className="flex justify-between gap-3 text-sm">
          <span>{live ? liveLine(work, tab) : progressLine(work)}</span>
          {percent !== null && (
            <span className="text-muted-foreground tabular-nums">
              {t("sheetPercent", String(percent))}
            </span>
          )}
        </p>
        <WorkProgress work={work} />
        {rereadOf(work) && <RereadStats work={work} />}
        {resume !== null && (
          <OpenButton workId={work.id} title={t("sheetCtrl")} className="mt-1.5 w-full">
            {resume}
          </OpenButton>
        )}
      </div>
      <RatingField work={work} />
      <Fold title={t("formState")} summary={t(STATE_KEYS[work.state])} {...fold("state")}>
        <ChoiceButtons
          label={t("formState")}
          options={WORK_STATES.map((state) => [state, t(STATE_KEYS[state])] as const)}
          value={work.state}
          onChoose={(state) => void actions.run({ type: "setState", ids: [work.id], state })}
        />
      </Fold>
      <Fold title={t("sheetNote")} summary={work.note} {...fold("note")}>
        <NoteField workId={work.id} note={work.note} />
      </Fold>
      <Fold title={t("sheetChapters")} summary={countLine(work)} {...fold("chapters")}>
        <ChapterList work={work} />
        {!rereadOf(work) && (
          <div className="mt-3">
            <RereadButton work={work} />
          </div>
        )}
      </Fold>
    </>
  );
}
