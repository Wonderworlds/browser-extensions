import { Button } from "@repo/ui/components/button";
import { SearchIcon } from "lucide-react";
import { useId, useState } from "react";
import { SiteTagList } from "@/components/SiteTagList";
import { useSiteTags } from "@/components/use-site-tags";
import { t } from "@/lib/i18n";
import { messaging } from "@/lib/protocol";
import type { TabState } from "@/lib/tab-state";
import { useToast } from "./context";
import { LinkToWork, PreviousRead, TextField, useWorkFields } from "./fields";
import {
  parseChapter,
  parseFields,
  shouldSavePick,
  type WorkFields,
  type WorkValues,
} from "./form";
import { ToastButton, ToastCard, ToastCover, ToastIcon } from "./ToastCard";
import { TypeChoice, useTypeChoice } from "./TypeChoice";

const numberText = (value: number | null | undefined): string =>
  value == null ? "" : String(value);

const fieldsOf = ({ analysis }: TabState): WorkFields => ({
  title: analysis?.title ?? "",
  chapter: numberText(analysis?.chapter),
  total: numberText(analysis?.total),
  cover: analysis?.cover ?? "",
});

export function followText(chapter: number | null, total: number | null): string {
  if (chapter === null) {
    return t("toastFollowText");
  }
  return total === null
    ? t("toastFollowTextChapter", String(chapter))
    : t("toastFollowTextTotal", [String(chapter), String(total)]);
}

/** Follows the work; the element targeted for its title or chapter then serves for the site. */
export async function follow(
  values: WorkValues,
  previousRead: boolean,
  savePick: boolean,
  tags: string[],
  typeId: string | null,
  versionOf?: string,
): Promise<undefined> {
  if (savePick) {
    await messaging.sendMessage("page.savePick", {});
  }
  await messaging.sendMessage("work.follow", { ...values, previousRead, tags, typeId, versionOf });
}

const readTags = () => messaging.sendMessage("page.tags", {});

export function useToastTags() {
  const { state, library } = useToast();
  return useSiteTags(state.analysis?.url ?? null, readTags, library.tags);
}
type ToastTags = ReturnType<typeof useToastTags>;

export const OfferedTags = ({ tags }: { tags: ToastTags }) => (
  <SiteTagList choice={tags} className="max-h-24" />
);

export async function ignore(): Promise<undefined> {
  await messaging.sendMessage("work.ignore", {});
}

export function NewWork() {
  const { state, run } = useToast();
  const { analysis } = state;
  // An element was targeted from the form: the frame may have been displayed again since.
  const fromForm = state.picked !== null && state.picked.target !== "zone";
  const [view, setView] = useState<"ask" | "edit" | "link">(fromForm ? "edit" : "ask");
  const [previous, setPrevious] = useState(true);
  const tags = useToastTags();
  const type = useTypeChoice();
  const title = analysis?.title ?? "";
  const chapter = analysis?.chapter ?? null;
  const total = analysis?.total ?? null;
  const cover = analysis?.cover ?? null;
  const picture = <ToastCover title={title} cover={cover} />;

  if (view === "link") {
    return <LinkToWork picture={picture} onBack={() => setView("ask")} />;
  }
  if (view === "edit" || !title) {
    return (
      <EditWork
        tags={tags}
        type={type}
        previous={previous}
        onPrevious={setPrevious}
        onBack={() => setView("ask")}
      />
    );
  }
  return (
    <ToastCard
      picture={picture}
      title={title}
      text={followText(chapter, total)}
      actions={
        <>
          <ToastButton
            onClick={() =>
              run(() =>
                follow({ title, chapter, total, cover }, previous, false, tags.labels, type.typeId),
              )
            }
          >
            {t("toastFollow")}
          </ToastButton>
          <ToastButton variant="outline" onClick={() => setView("edit")}>
            {t("toastEdit")}
          </ToastButton>
          <ToastButton variant="ghost" onClick={() => run(ignore)}>
            {t("toastIgnore")}
          </ToastButton>
        </>
      }
    >
      <PreviousRead chapter={chapter} checked={previous} onChange={setPrevious} />
      <TypeChoice choice={type} />
      <OfferedTags tags={tags} />
      <Button
        type="button"
        variant="link"
        className="h-auto justify-start whitespace-normal p-0 text-left text-[13px] underline"
        onClick={() => setView("link")}
      >
        {t("toastAlready")}
      </Button>
    </ToastCard>
  );
}

function EditWork({
  tags,
  type,
  previous,
  onPrevious,
  onBack,
}: {
  tags: ToastTags;
  type: ReturnType<typeof useTypeChoice>;
  previous: boolean;
  onPrevious: (previous: boolean) => void;
  onBack: () => void;
}) {
  const { state, run } = useToast();
  const formId = useId();
  const { fields, change, errorOf, refuse } = useWorkFields(fieldsOf(state));
  const chapter = parseChapter(fields.chapter);

  const submit = () => {
    const parsed = parseFields(fields);
    if (parsed.ok) {
      const savePick = shouldSavePick(state.picked, fields);
      run(() => follow(parsed.values, previous, savePick, tags.labels, type.typeId));
    } else {
      refuse(parsed.error);
    }
  };
  return (
    <ToastCard
      picture={<ToastCover title={fields.title} cover={fields.cover || null} />}
      title={t("toastCheck")}
      actions={
        <>
          <ToastButton type="submit" form={formId}>
            {t("toastFollow")}
          </ToastButton>
          <ToastButton variant="ghost" onClick={onBack}>
            {t("back")}
          </ToastButton>
        </>
      }
    >
      <form
        id={formId}
        className="grid grid-cols-2 gap-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div className="col-span-2">
          <TextField
            label={t("toastWork")}
            value={fields.title}
            onChange={change("title")}
            aim="title"
            error={errorOf("title")}
            focus
          />
        </div>
        <TextField
          label={t("toastChapter")}
          value={fields.chapter}
          onChange={change("chapter")}
          aim="chapter"
          error={errorOf("chapter")}
          numeric
        />
        <TextField
          label={t("toastTotal")}
          value={fields.total}
          onChange={change("total")}
          aim="total"
          error={errorOf("total")}
          placeholder={t("toastTotalHint")}
          numeric
        />
        <div className="col-span-2">
          <TextField
            label={t("toastCover")}
            value={fields.cover}
            onChange={change("cover")}
            aim="cover"
            error={errorOf("cover")}
            placeholder={t("toastCoverHint")}
          />
        </div>
      </form>
      <PreviousRead
        chapter={chapter === "invalid" ? null : chapter}
        checked={previous}
        onChange={onPrevious}
      />
      <TypeChoice choice={type} />
      <OfferedTags tags={tags} />
    </ToastCard>
  );
}

export function UnknownTitle() {
  const { state, run } = useToast();
  const formId = useId();
  const [linking, setLinking] = useState(false);
  const [previous, setPrevious] = useState(true);
  const { fields, change, errorOf, refuse } = useWorkFields(fieldsOf(state));
  const tags = useToastTags();
  const type = useTypeChoice();
  const picture = <ToastIcon icon={SearchIcon} />;

  if (linking) {
    return <LinkToWork picture={picture} onBack={() => setLinking(false)} />;
  }
  const submit = () => {
    const parsed = parseFields(fields);
    if (parsed.ok) {
      const savePick = shouldSavePick(state.picked, fields);
      run(() => follow(parsed.values, previous, savePick, tags.labels, type.typeId));
    } else {
      refuse(parsed.error);
    }
  };
  return (
    <ToastCard
      picture={picture}
      title={t("toastUnknownTitle")}
      actions={
        <>
          <ToastButton type="submit" form={formId}>
            {t("toastFollow")}
          </ToastButton>
          <ToastButton variant="outline" onClick={() => setLinking(true)}>
            {t("toastLinkWork")}
          </ToastButton>
          <ToastButton variant="ghost" onClick={() => run(ignore)}>
            {t("toastIgnore")}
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
          label={t("toastTitle")}
          value={fields.title}
          onChange={change("title")}
          aim="title"
          error={errorOf("title")}
          placeholder={t("toastTitleHint")}
        />
      </form>
      <PreviousRead
        chapter={state.analysis?.chapter ?? null}
        checked={previous}
        onChange={setPrevious}
      />
      <TypeChoice choice={type} />
      <OfferedTags tags={tags} />
    </ToastCard>
  );
}
