import { Button } from "@repo/ui/components/button";
import { Checkbox } from "@repo/ui/components/checkbox";
import { Input } from "@repo/ui/components/input";
import { Label } from "@repo/ui/components/label";
import { PlayIcon } from "lucide-react";
import { type FormEvent, useId, useMemo, useState } from "react";
import { t } from "@/lib/i18n";
import type { Work } from "@/lib/model";
import { isRead, maxRead, openPosition, rereadOf } from "@/lib/progress";
import { type ChapterRange, chapterNumbers, openableChapters, rangeAround } from "../lib/chapters";
import { usePanel } from "../lib/use-panel";
import { parseNumber } from "../lib/work-form";
import { OpenButton } from "./OpenButton";

const STEP = 50;

/** Only a few chapters are displayed around the current one: a work may have thousands. */
export function ChapterList({ work }: { work: Work }) {
  const { actions } = usePanel();
  const numbers = useMemo(() => chapterNumbers(work), [work]);
  const openable = useMemo(() => openableChapters(work), [work]);
  // Chosen once: checking a chapter must not move the list under the pointer.
  const [first] = useState(() => rangeAround(numbers, work));
  const [more, setMore] = useState<ChapterRange>({ start: 0, end: 0 });
  const start = Math.max(0, first.start - more.start);
  const end = Math.min(numbers.length, Math.max(first.end, 6) + more.end);
  const position = openPosition(work);
  const again = rereadOf(work);
  const readLabel = (n: number) => {
    if (again && n === again.chapter) {
      return t("sheetLastRead");
    }
    return t(again && n === maxRead(work) ? "sheetMaxRead" : "sheetChapterRead");
  };

  const toggle = (chapter: number, read: boolean) =>
    void actions.run(
      read
        ? { type: "readChapters", id: work.id, chapters: [chapter] }
        : { type: "unreadChapter", id: work.id, chapter },
    );

  return (
    <section className="flex flex-col gap-1">
      <h2 className="font-semibold text-[13px]">{t("sheetChapters")}</h2>
      {start > 0 && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setMore({ ...more, start: more.start + STEP })}
        >
          {t("sheetChaptersBefore")}
        </Button>
      )}
      <ul>
        {numbers.slice(start, end).map((n) => {
          const read = isRead(work, n);
          return (
            <li
              key={n}
              className="flex min-h-10 items-center gap-3 border-b [contain-intrinsic-size:auto_41px] [content-visibility:auto]"
            >
              <Checkbox
                className="ml-1"
                checked={read}
                aria-label={t("sheetChapterMark", [String(n)])}
                title={t("sheetChapterMark", [String(n)])}
                onCheckedChange={(checked) => toggle(n, checked === true)}
              />
              <span className="flex-1 text-sm">{t("sheetChapter", [String(n)])}</span>
              {position?.chapter === n && position.page > 0 ? (
                <span className="text-muted-foreground text-xs">
                  {t("sheetChapterPage", [String(position.page)])}
                </span>
              ) : (
                read && <span className="text-success text-xs">{readLabel(n)}</span>
              )}
              {openable.has(n) ? (
                <OpenButton
                  workId={work.id}
                  chapter={n}
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("sheetChapterOpen", [String(n)])}
                  title={t("sheetChapterOpen", [String(n)])}
                >
                  <PlayIcon />
                </OpenButton>
              ) : (
                <span className="size-8" />
              )}
            </li>
          );
        })}
      </ul>
      {end < numbers.length && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setMore({ ...more, end: more.end + STEP })}
        >
          {t("sheetChaptersAfter")}
        </Button>
      )}
      <ReadUpTo work={work} />
    </section>
  );
}

function ReadUpTo({ work }: { work: Work }) {
  const { actions } = usePanel();
  const id = useId();
  const [text, setText] = useState("");
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const chapter = parseNumber(text);
    if (chapter === null || (work.total !== null && chapter > work.total)) {
      setError(
        work.total === null ? t("formNumberInvalid") : t("sheetFixError", [String(work.total)]),
      );
      return;
    }
    setError("");
    const undo = await actions.run({ type: "setReadThrough", id: work.id, chapter });
    if (undo) {
      setText("");
      actions.notify(t("sheetFixed"), undo);
    }
  };

  return (
    <form className="mt-3 flex flex-col gap-2" onSubmit={(event) => void submit(event)}>
      <div className="flex items-center gap-2">
        <Label htmlFor={id} className="flex-1">
          {t("sheetFix")}
        </Label>
        <Input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          placeholder={String(maxRead(work))}
          className="w-18 text-sm"
          value={text}
          aria-invalid={error !== ""}
          aria-describedby={`${id}-error`}
          onChange={(event) => {
            setText(event.target.value);
            setError("");
          }}
        />
        <Button type="submit" variant="outline">
          {t("sheetFixSave")}
        </Button>
      </div>
      <p id={`${id}-error`} role="alert" className="text-destructive text-xs empty:hidden">
        {error}
      </p>
    </form>
  );
}
