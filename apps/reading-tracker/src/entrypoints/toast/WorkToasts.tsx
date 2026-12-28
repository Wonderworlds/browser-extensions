import { Label } from "@repo/ui/components/label";
import { RadioGroup, RadioGroupItem } from "@repo/ui/components/radio-group";
import { ArrowLeftRightIcon, CheckIcon, SearchIcon, Trash2Icon } from "lucide-react";
import { useId, useState } from "react";
import { plural, t } from "@/lib/i18n";
import type { Library, Work } from "@/lib/model";
import { countRead, maxRead } from "@/lib/progress";
import { messaging } from "@/lib/protocol";
import { versionsOf } from "@/lib/versions";
import { typeName } from "@/lib/work-types";
import { closeToast, useToast } from "./context";
import { otherSource, pageHost, sharedIdName, siteName } from "./facts";
import { fieldError, TextField } from "./fields";
import { parseChapter } from "./form";
import { ToastButton, ToastCard, ToastCover, ToastIcon, UndoButton } from "./ToastCard";
import type { ToastProps } from "./types";

const readText = (work: Work): string =>
  maxRead(work) > 0 ? t("toastNumberRead", String(maxRead(work))) : t("stateTodo");

export async function linkTo(workId: string, sameAs?: number): Promise<undefined> {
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

function versionText(library: Library, version: Work): string {
  const type = typeName(library.types, version.typeId);
  return type ? t("toastAddedVersionType", type) : t("toastAddedVersion", version.title);
}

export function Added({ toast }: ToastProps<"added">) {
  const { library, state, run } = useToast();
  const work = library.works[toast.workId];
  const version = work && versionsOf(library, work)[0];
  const type = work && typeName(library.types, work.typeId);
  return (
    <ToastCard
      picture={<ToastIcon icon={CheckIcon} tone="success" />}
      title={version && type ? t("toastAddedIn", [work.title, type]) : t("toastAdded")}
      text={version ? versionText(library, version) : work && addedText(work, state.chapter)}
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

const NEW = "new";

export function SeveralWorks({ toast }: ToastProps<"severalWorks">) {
  const { library, run } = useToast();
  const works = toast.workIds.flatMap((id) => library.works[id] ?? []);
  const [choice, setChoice] = useState(works[0]?.id ?? NEW);
  const choose = () => (choice === NEW ? separate() : linkTo(choice));
  const options = [
    ...works.map((work) => ({
      value: work.id,
      title: work.title,
      text: [typeName(library.types, work.typeId), readText(work)].filter(Boolean).join(" · "),
    })),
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

export function Choice({ value, title, text }: { value: string; title: string; text: string }) {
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
  const read = String(maxRead(work));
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
