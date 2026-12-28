import { plural, t } from "@/lib/i18n";
import type { Work } from "@/lib/model";
import {
  countRead,
  type Group,
  groupOf,
  isUpToDate,
  maxRead,
  nextChapter,
  openPosition,
  rereadOf,
  resumeTarget,
} from "@/lib/progress";

/** Short texts that describe where the user is in a work. */

export const STATE_KEYS = {
  todo: "stateTodo",
  reading: "stateReading",
  paused: "statePaused",
  done: "stateDone",
} as const;

export const groupLabel = (group: Group): string =>
  t(group === "upToDate" ? "stateUpToDate" : STATE_KEYS[group]);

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

/** "Ch. 12, page 9 of 20", "Ch. 8 to read, of 12", "To start"... */
export function progressLine(work: Work): string {
  return rereadOf(work)
    ? t("workLineAgain", [placeLine(work) ?? nextLine(work, null), String(maxRead(work))])
    : readingLine(work);
}

/** "Ch. 12, page 9 of 20": inside a chapter. */
function placeLine(work: Work): string | null {
  const position = openPosition(work);
  if (!position) {
    return null;
  }
  return position.pages > 0 || position.ratio === 0
    ? chapterLine(position.chapter, position.page, position.pages)
    : t("workLinePercent", [
        String(position.chapter),
        String(Math.max(1, Math.round(position.ratio * 100))),
      ]);
}

function nextLine(work: Work, total: number | null): string {
  const next = String(nextChapter(work));
  return total === null ? t("workLineNext", [next]) : t("workLineNextOf", [next, String(total)]);
}

function readingLine(work: Work): string {
  const group = groupOf(work);
  if (group === "done") {
    const count = countRead(work);
    return count > 0 ? readLine(count, null) : t("stateDone");
  }
  if (group === "upToDate") {
    return t("workLineRead", [String(maxRead(work))]);
  }
  const place = placeLine(work);
  if (place !== null) {
    return place;
  }
  if (maxRead(work) > 0) {
    return nextLine(work, work.total);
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
  const last = maxRead(work);
  const again = rereadOf(work) !== null;
  if (!again && target.kind !== "next" && last > 0 && (isUpToDate(work) || work.state === "done")) {
    return t("workResumeReopen", [String(last)]);
  }
  return last === 0 ? t("workResumeStart") : t("workResumeNext", [String(nextChapter(work))]);
}

/** Place of the reading in the work, from 0 to 100; null when its length is unknown. */
export function progressPercent(work: Work): number | null {
  const again = rereadOf(work);
  if (again) {
    const read = Math.floor(again.chapter) + chapterPart(work);
    return Math.min(100, Math.round((read / (work.total || maxRead(work))) * 100));
  }
  if (work.state === "done" || isUpToDate(work)) {
    return 100;
  }
  if (!work.total) {
    return null;
  }
  return Math.min(100, Math.round(((countRead(work) + chapterPart(work)) / work.total) * 100));
}

/** Same, for the furthest progress: ahead of the reading while the work is read again. */
export function reachPercent(work: Work): number | null {
  if (!rereadOf(work)) {
    return progressPercent(work);
  }
  return work.state === "done" || !work.total
    ? 100
    : Math.min(100, Math.round((countRead(work) / work.total) * 100));
}

function chapterPart(work: Work): number {
  const position = openPosition(work);
  if (!position) {
    return 0;
  }
  return position.pages > 0 ? position.page / position.pages : position.ratio;
}
