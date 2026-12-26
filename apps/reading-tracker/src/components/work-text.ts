import { plural, t } from "@/lib/i18n";
import type { Work } from "@/lib/model";
import {
  countRead,
  groupOf,
  isRead,
  isUpToDate,
  lastRead,
  nextChapter,
  resumeTarget,
} from "@/lib/progress";

/** Short texts that describe where the user is in a work. */

export const STATE_KEYS = {
  todo: "stateTodo",
  reading: "stateReading",
  paused: "statePaused",
  done: "stateDone",
} as const;

export function chapterLine(chapter: number, page: number, pages: number): string {
  return pages > 0
    ? t("workLinePage", [String(chapter), String(Math.max(1, page)), String(pages)])
    : t("workLineChapter", [String(chapter)]);
}

function readLine(count: number, total: number | null): string {
  return total === null
    ? plural(
        count,
        t("workLineChaptersReadOne", [String(count)]),
        t("workLineChaptersReadOther", [String(count)]),
      )
    : plural(
        count,
        t("workLineChaptersReadOfOne", [String(count), String(total)]),
        t("workLineChaptersReadOfOther", [String(count), String(total)]),
      );
}

/** "7 chapters read of 12". */
export function countLine(work: Work): string {
  return readLine(countRead(work), work.total);
}

/** The saved position, when it is in a chapter that is not finished. */
export function openPosition(work: Work) {
  return work.position && !isRead(work, work.position.chapter) ? work.position : null;
}

/** "Ch. 12, page 9 of 20", "Ch. 8 to read, of 12", "To start"... */
export function progressLine(work: Work): string {
  const group = groupOf(work);
  if (group === "done") {
    const count = countRead(work);
    return count > 0 ? readLine(count, null) : t("stateDone");
  }
  if (group === "upToDate") {
    return t("workLineRead", [String(lastRead(work))]);
  }
  const position = openPosition(work);
  if (position) {
    return position.pages > 0 || position.ratio === 0
      ? chapterLine(position.chapter, position.page, position.pages)
      : t("workLinePercent", [
          String(position.chapter),
          String(Math.max(1, Math.round(position.ratio * 100))),
        ]);
  }
  if (lastRead(work) > 0) {
    const next = String(nextChapter(work));
    return work.total === null
      ? t("workLineNext", [next])
      : t("workLineNextOf", [next, String(work.total)]);
  }
  return work.total === null
    ? t("stateTodo")
    : plural(
        work.total,
        t("workLineTotalOne", [String(work.total)]),
        t("workLineTotalOther", [String(work.total)]),
      );
}

/** Label of the button that opens the work; null when no address is known. */
export function resumeLabel(work: Work): string | null {
  const target = resumeTarget(work);
  if (!target) {
    return null;
  }
  const position = openPosition(work);
  if (target.kind === "position" && position) {
    return position.page > 1
      ? t("workResumePage", [String(position.page)])
      : t("workResumeChapter", [String(position.chapter)]);
  }
  const last = lastRead(work);
  if (target.kind !== "next" && last > 0 && (isUpToDate(work) || work.state === "done")) {
    return t("workResumeReopen", [String(last)]);
  }
  return last === 0 ? t("workResumeStart") : t("workResumeNext", [String(nextChapter(work))]);
}

/** Share of the work that is read, from 0 to 100; null when its length is unknown. */
export function progressPercent(work: Work): number | null {
  if (work.state === "done" || isUpToDate(work)) {
    return 100;
  }
  if (!work.total) {
    return null;
  }
  const position = openPosition(work);
  const chapterPart = position
    ? position.pages > 0
      ? position.page / position.pages
      : position.ratio
    : 0;
  return Math.min(100, Math.round(((countRead(work) + chapterPart) / work.total) * 100));
}
