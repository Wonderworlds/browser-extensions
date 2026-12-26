import { Label } from "@repo/ui/components/label";
import { RadioGroup, RadioGroupItem } from "@repo/ui/components/radio-group";
import { ArrowLeftRightIcon, CheckIcon, SearchIcon, Trash2Icon } from "lucide-react";
import { useId, useState } from "react";
import { WorkCover } from "@/components/WorkCover";
import { plural, t } from "@/lib/i18n";
import type { Work } from "@/lib/model";
import { countRead, lastRead } from "@/lib/progress";
import { messaging } from "@/lib/protocol";
import { closeToast, useToast } from "./context";
import { otherSource, pageHost, sharedIdName, siteName } from "./facts";
import { fieldError, LinkToWork, TextField } from "./fields";
import { parseChapter } from "./form";
import { ToastButton, ToastCard, ToastCover, ToastIcon, UndoButton } from "./ToastCard";
import type { ToastProps } from "./types";

const readText = (work: Work): string =>
  lastRead(work) > 0 ? t("toastNumberRead", String(lastRead(work))) : t("stateTodo");

async function linkTo(workId: string, sameAs?: number): Promise<undefined> {
  await messaging.sendMessage("work.link", {
    workId,
    ...(sameAs === undefined ? {} : { sameAs }),
  });
}

async function separate(): Promise<undefined> {
  await messaging.sendMessage("work.separate", {});
}

/** Shows the page of a work, or the whole list, in the panel. */
export async function showPanel(workId?: string): Promise<undefined> {
  await messaging.sendMessage("panel.show", workId ? { workId } : {});
  return closeToast();
}

function addedText(work: Work, chapter: number | null): string {
  if (chapter === null) {
    return work.title;
  }
  const count = countRead(work);
  const values = [String(chapter), String(count)];
  return count === 0
    ? t("toastAddedChapter", String(chapter))
    : plural(count, t("toastAddedChapterOne", values), t("toastAddedChapterMany", values));
}

export function Added({ toast }: ToastProps<"added">) {
  const { library, state, run } = useToast();
  const work = library.works[toast.workId];
  return (
    <ToastCard
      picture={<ToastIcon icon={CheckIcon} tone="success" />}
      title={t("toastAdded")}
      text={work && addedText(work, state.chapter)}
      actions={
        <>
          <ToastButton variant="outline" onClick={() => run(() => showPanel())}>
            {t("toastSeeList")}
          </ToastButton>
          <UndoButton undo={toast.undo} />
        </>
      }
    />
  );
}

export function IgnoredWork({ toast }: ToastProps<"ignored">) {
  return (
    <ToastCard
      picture={<ToastIcon icon={CheckIcon} tone="success" />}
      title={t("toastIgnored")}
      text={toast.title}
      actions={<UndoButton undo={toast.undo} />}
    />
  );
}

const SAME_REASONS = {
  title: "toastSameTitle",
  altTitle: "toastSameAlt",
  externalId: "toastSameId",
} as const;

export function SameWork({ toast }: ToastProps<"sameWork">) {
  const { library, state, run } = useToast();
  const [choosing, setChoosing] = useState(false);
  const picture = <ToastIcon icon={SearchIcon} />;
  const work = library.works[toast.workId];
  const { analysis } = state;
  if (!work) {
    return null;
  }
  if (choosing) {
    return <LinkToWork picture={picture} onBack={() => setChoosing(false)} />;
  }
  const chapter = analysis?.chapter ?? null;
  return (
    <ToastCard
      picture={picture}
      title={t("toastSame")}
      text={t(SAME_REASONS[toast.reason])}
      actions={
        <>
          <ToastButton onClick={() => run(() => linkTo(work.id))}>{t("toastYesLink")}</ToastButton>
          <ToastButton variant="outline" onClick={() => run(separate)}>
            {t("toastNo")}
          </ToastButton>
          <ToastButton variant="ghost" onClick={() => setChoosing(true)}>
            {t("toastOther")}
          </ToastButton>
        </>
      }
    >
      <dl className="grid gap-2">
        <Compared
          label={t("toastInList")}
          title={work.title}
          cover={work.cover}
          text={readText(work)}
        />
        <Compared
          label={t("toastOnPage")}
          title={analysis?.title ?? ""}
          cover={analysis?.cover ?? null}
          text={chapter === null ? "" : t("toastNumber", String(chapter))}
        />
      </dl>
    </ToastCard>
  );
}

function Compared({
  label,
  title,
  cover,
  text,
}: {
  label: string;
  title: string;
  cover: string | null;
  text: string;
}) {
  return (
    <div className="rounded-md bg-muted p-2">
      <dt className="mb-1 text-muted-foreground text-xs">{label}</dt>
      <dd className="flex items-center gap-2">
        <WorkCover title={title} cover={cover} className="h-10 w-7 bg-background" />
        <span className="min-w-0">
          <span className="block font-medium text-[13px]">{title}</span>
          <span className="block text-muted-foreground text-xs">{text}</span>
        </span>
      </dd>
    </div>
  );
}

const NEW = "new";

export function SeveralWorks({ toast }: ToastProps<"severalWorks">) {
  const { library, run } = useToast();
  const works = toast.workIds.flatMap((id) => library.works[id] ?? []);
  const [choice, setChoice] = useState(works[0]?.id ?? NEW);
  const choose = () => (choice === NEW ? separate() : linkTo(choice));
  const options = [
    ...works.map((work) => ({ value: work.id, title: work.title, text: readText(work) })),
    { value: NEW, title: t("toastNewWork"), text: t("toastNewWorkText") },
  ];
  return (
    <ToastCard
      picture={<ToastIcon icon={SearchIcon} />}
      title={t("toastWhich")}
      text={works.length === 2 ? t("toastWhichTwo") : t("toastWhichMany", String(works.length))}
      actions={<ToastButton onClick={() => run(choose)}>{t("toastContinue")}</ToastButton>}
    >
      <RadioGroup
        aria-label={t("toastWork")}
        value={choice}
        onValueChange={setChoice}
        className="gap-2"
      >
        {options.map((option) => (
          <Choice key={option.value} {...option} />
        ))}
      </RadioGroup>
    </ToastCard>
  );
}

function Choice({ value, title, text }: { value: string; title: string; text: string }) {
  const id = useId();
  return (
    <Label htmlFor={id} className="gap-2.5 rounded-md bg-muted p-2.5 leading-normal">
      <RadioGroupItem id={id} value={value} />
      <span className="min-w-0">
        <span className="block text-[13px]">{title}</span>
        <span className="block font-normal text-muted-foreground text-xs">{text}</span>
      </span>
    </Label>
  );
}

export function AutoLinked({ toast }: ToastProps<"autoLinked">) {
  const { library, state, run, close } = useToast();
  const work = library.works[toast.workId];
  if (!work) {
    return null;
  }
  const idName = sharedIdName(work, state.analysis);
  const texts = [
    idName ? t("toastAutoText", idName) : t("toastAutoTextAny"),
    state.chapter === null ? "" : t("toastAutoNext", String(state.chapter)),
  ];
  return (
    <ToastCard
      picture={<ToastCover title={work.title} cover={work.cover} />}
      title={t("toastAuto", [work.title, pageHost(state)])}
      text={texts.filter(Boolean).join(" ")}
      actions={
        <>
          <ToastButton onClick={close}>{t("toastOk")}</ToastButton>
          <ToastButton variant="outline" onClick={() => run(separate)}>
            {t("toastSeparate")}
          </ToastButton>
        </>
      }
    />
  );
}

export function Linked({ toast }: ToastProps<"linked">) {
  const { library, state, run } = useToast();
  return (
    <ToastCard
      picture={<ToastIcon icon={CheckIcon} tone="success" />}
      title={t("toastLinked", library.works[toast.workId]?.title ?? "")}
      text={t("toastLinkedText", pageHost(state))}
      actions={
        <>
          <ToastButton variant="outline" onClick={() => run(() => showPanel(toast.workId))}>
            {t("toastSeeWork")}
          </ToastButton>
          <UndoButton undo={toast.undo} />
        </>
      }
    />
  );
}

export function Numbering({ toast }: ToastProps<"numbering">) {
  const { library, state, run } = useToast();
  const formId = useId();
  const [chapter, setChapter] = useState("");
  const [invalid, setInvalid] = useState(false);
  const work = library.works[toast.workId];
  if (!work) {
    return null;
  }
  const read = String(lastRead(work));
  const other = otherSource(work, state.siteId);
  const host = pageHost(state);
  const total = state.analysis?.total ?? null;
  const texts = [
    other
      ? t("toastNumberingAtSite", [read, siteName(library, other)])
      : t("toastNumberingAt", read),
    total === null ? t("toastNumberingOther", host) : t("toastNumberingCut", [host, String(total)]),
  ];
  const submit = () => {
    const sameAs = parseChapter(chapter);
    if (sameAs === null || sameAs === "invalid") {
      setInvalid(true);
    } else {
      run(() => linkTo(work.id, sameAs));
    }
  };
  return (
    <ToastCard
      picture={<ToastIcon icon={ArrowLeftRightIcon} tone="warning" />}
      title={t("toastNumbering")}
      text={texts.join(" ")}
      actions={
        <>
          <ToastButton type="submit" form={formId}>
            {t("save")}
          </ToastButton>
          <ToastButton variant="ghost" onClick={() => run(separate)}>
            {t("toastApart")}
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
          label={t("toastNumberingField", read)}
          value={chapter}
          onChange={(value) => {
            setInvalid(false);
            setChapter(value);
          }}
          error={invalid ? fieldError("chapter") : undefined}
          numeric
        />
      </form>
    </ToastCard>
  );
}

export function Removed({ toast }: ToastProps<"removed">) {
  return (
    <ToastCard
      picture={<ToastIcon icon={Trash2Icon} />}
      title={t("toastRemoved", toast.title)}
      text={toast.undo === null ? undefined : t("toastRemovedText")}
      actions={<UndoButton undo={toast.undo} />}
    />
  );
}
