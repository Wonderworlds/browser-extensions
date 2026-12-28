import { BookOpenIcon, CheckIcon, FileQuestionIcon, HashIcon } from "lucide-react";
import { useId } from "react";
import { t } from "@/lib/i18n";
import type { Work } from "@/lib/model";
import { currentRead, isRead, maxRead, nextChapter, rereadOf, resumeChapter } from "@/lib/progress";
import { messaging } from "@/lib/protocol";
import { closeToast, useToast } from "./context";
import { pageHost, siteName, siteNumber } from "./facts";
import { TextField, useWorkFields } from "./fields";
import { parseChapter, shouldSavePick } from "./form";
import { openProps } from "./open-props";
import { RateWork } from "./RateToasts";
import { ToastButton, ToastCard, ToastCover, ToastIcon, UndoButton } from "./ToastCard";
import type { ToastProps } from "./types";
import { showPanel } from "./WorkToasts";

const NO_FIELDS = { title: "", chapter: "", total: "", cover: "" };

export function UnknownChapter({ toast }: ToastProps<"unknownChapter">) {
  const { library, state, run } = useToast();
  const formId = useId();
  const { fields, change, errorOf, refuse } = useWorkFields(NO_FIELDS);
  const work = library.works[toast.workId];
  if (!work) {
    return null;
  }
  const submit = () => {
    const chapter = parseChapter(fields.chapter);
    if (chapter === null || chapter === "invalid") {
      refuse("chapter");
      return;
    }
    run(async () => {
      if (shouldSavePick(state.picked, fields)) {
        await messaging.sendMessage("page.savePick", {});
      }
      await messaging.sendMessage("reading.chapter", { chapter });
      return undefined; // Another question may follow: the background decides.
    });
  };
  const peek = async (): Promise<undefined> => {
    await messaging.sendMessage("reading.peek", { peek: true });
  };
  return (
    <ToastCard
      picture={<ToastIcon icon={HashIcon} />}
      title={t("toastUnknownChapter")}
      text={t("toastUnknownChapterText")}
      actions={
        <>
          <ToastButton type="submit" form={formId}>
            {t("save")}
          </ToastButton>
          <ToastButton variant="ghost" onClick={() => run(peek)}>
            {t("toastDontCount")}
          </ToastButton>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <TextField
          label={t("toastChapter")}
          value={fields.chapter}
          onChange={change("chapter")}
          aim="chapter"
          error={errorOf("chapter")}
          placeholder={String(siteNumber(work, state.siteId, nextChapter(work)))}
          numeric
        />
      </form>
    </ToastCard>
  );
}

export function Jump({ toast }: ToastProps<"jump">) {
  const { library, run } = useToast();
  const work = library.works[toast.workId];
  if (!work) {
    return null;
  }
  const { chapter } = toast;
  const max = maxRead(work);
  const known = isRead(work, chapter);
  const again = rereadOf(work) !== null;
  const choose = (choice: "update" | "goto" | "peek") =>
    run(async () => {
      await messaging.sendMessage("reading.jump", { choice });
      return undefined;
    });
  const last = currentRead(work);
  const texts = [
    last > 0
      ? t("toastJumpText", [String(last), String(chapter)])
      : t("toastJumpTextNone", String(chapter)),
    known || again ? t("toastJumpMax", String(max)) : "",
  ];
  return (
    <ToastCard
      picture={<ToastCover title={work.title} cover={work.cover} />}
      title={known ? t("toastJumpBack") : t(again ? "toastJumpAhead" : "toastJump")}
      text={texts.filter(Boolean).join(" ")}
      actions={
        <>
          <ToastButton onClick={() => choose("update")}>{updateLabel(work, chapter)}</ToastButton>
          <ToastButton variant="outline" onClick={() => choose("goto")}>
            {t(known || again ? "toastJumpReturn" : "toastJumpGo", String(resumeChapter(work)))}
          </ToastButton>
          <ToastButton variant="ghost" onClick={() => choose("peek")}>
            {t("toastPeek")}
          </ToastButton>
        </>
      }
    />
  );
}

/** What "update my progress" does for this chapter. */
function updateLabel(work: Work, chapter: number): string {
  if (isRead(work, chapter)) {
    return t("toastJumpReread", String(chapter));
  }
  const first = Math.floor(maxRead(work)) + 1;
  const last = Math.ceil(chapter) - 1;
  if (first > last) {
    return t("toastJumpContinue", String(chapter));
  }
  return first === last
    ? t("toastJumpMarkOne", String(first))
    : t("toastJumpMark", [String(first), String(last)]);
}

export function Finished({ toast }: ToastProps<"finished">) {
  const { state, library } = useToast();
  const work = library.works[toast.workId];
  if (toast.rate && work) {
    const text = t("rateFinishedText", work.title);
    return <RateWork work={work} title={t("toastFinished")} text={text} finished />;
  }
  return (
    <ToastCard
      picture={<ToastIcon icon={CheckIcon} tone="success" />}
      title={t("toastFinished")}
      text={t("toastFinishedText", pageHost(state))}
      actions={<UndoButton undo={toast.undo} />}
    />
  );
}

export function Resumed({ toast }: ToastProps<"resumed">) {
  const { library, state, run } = useToast();
  const title = library.works[toast.workId]?.title ?? "";
  const fromStart = async (): Promise<undefined> => {
    await messaging.sendMessage("reading.fromStart", {});
  };
  return (
    <ToastCard
      picture={<ToastIcon icon={BookOpenIcon} />}
      title={toast.page === null ? t("toastResumedPlace") : t("toastResumed", String(toast.page))}
      text={state.chapter === null ? title : t("toastResumedText", [title, String(state.chapter)])}
      actions={
        <ToastButton variant="outline" onClick={() => run(fromStart)}>
          {t("toastFromStart")}
        </ToastButton>
      }
    />
  );
}

export function NextByButton({ toast }: ToastProps<"nextByButton">) {
  const work = useToast().library.works[toast.workId];
  return (
    <ToastCard
      picture={<ToastCover title={work?.title ?? ""} cover={work?.cover ?? null} />}
      title={t("toastNext", String(toast.lastRead))}
      text={t("toastNextText", String(toast.next))}
    />
  );
}

export function Missing({ toast }: ToastProps<"missing">) {
  const { library, run } = useToast();
  const { workId, otherSiteId } = toast;
  const work = library.works[workId];
  if (!work) {
    return null;
  }
  const source = work.sources.find((item) => item.siteId === otherSiteId);
  const other = source && siteName(library, source);
  const openOther = (newTab: boolean) =>
    run(async () => {
      const opened = await messaging.sendMessage("nav.openWork", {
        workId,
        newTab,
        ...(otherSiteId === null ? {} : { siteId: otherSiteId }),
      });
      return opened ? closeToast() : t("toastNoAddress");
    });
  return (
    <ToastCard
      picture={<ToastIcon icon={FileQuestionIcon} tone="warning" />}
      title={t("toastMissing", toast.host)}
      text={other ? t("toastMissingText", [work.title, other]) : t("toastMissingAlone", work.title)}
      actions={
        <>
          {other && <ToastButton {...openProps(openOther)}>{t("toastOpenOn", other)}</ToastButton>}
          <ToastButton
            variant={other ? "outline" : "default"}
            onClick={() => run(() => showPanel(workId))}
          >
            {t("toastSeeWork")}
          </ToastButton>
        </>
      }
    />
  );
}
