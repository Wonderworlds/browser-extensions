import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@repo/ui/components/button";
import { Form } from "@repo/ui/components/form";
import { Label } from "@repo/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/select";
import { Switch } from "@repo/ui/components/switch";
import { PencilIcon } from "lucide-react";
import { useId, useState } from "react";
import { useForm } from "react-hook-form";
import { FavoriteButton } from "@/components/FavoriteButton";
import { WorkCover } from "@/components/WorkCover";
import { countLine, resumeLabel, STATE_KEYS } from "@/components/work-text";
import { t } from "@/lib/i18n";
import { type Library, WORK_STATES, type Work, workStateSchema } from "@/lib/model";
import type { TabState } from "@/lib/tab-state";
import { usePanel } from "../lib/use-panel";
import { commandsToEdit, formOfWork, workFormSchema } from "../lib/work-form";
import { ChapterList } from "./ChapterList";
import { NoteField } from "./NoteField";
import { OpenButton } from "./OpenButton";
import { RatingField } from "./RatingField";
import { ReadingStats } from "./ReadingStats";
import { SourceList } from "./SourceList";
import { TagsField } from "./TagsField";
import { WorkFields } from "./WorkFields";

/** Everything about one work. Use the id of the work as `key`: fields keep what is typed. */
export function WorkSheet({ work, library, tab }: { work: Work; library: Library; tab: TabState }) {
  const { actions, framed, go } = usePanel();
  const [editing, setEditing] = useState(false);
  const resume = resumeLabel(work);
  const saga = library.sagas.find((item) => item.id === work.saga?.id);
  const volume = work.saga?.volume ?? null;

  const remove = async () => {
    const undo = await actions.run({ type: "removeWorks", ids: [work.id] });
    if (undo === null) {
      return;
    }
    go({ kind: "library" });
    if (!framed) {
      // The page next to the side panel may not be followed, and then shows no toast.
      actions.notify(t("sheetRemoved", [work.title]), undo);
    }
    await actions.showInPage({ kind: "removed", title: work.title, undo });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4.5 overflow-y-auto p-4">
      <div className="flex items-start gap-3">
        <WorkCover title={work.title} cover={work.cover} className="h-18 w-13" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="break-words font-semibold text-[15px] leading-tight">{work.title}</h2>
          {work.authors && work.authors.length > 0 && (
            <p className="break-words text-xs">{work.authors.join(", ")}</p>
          )}
          {saga && (
            <p className="text-muted-foreground text-xs">
              {volume === null ? saga.title : t("sheetVolumeOf", [saga.title, String(volume)])}
            </p>
          )}
          <p className="text-muted-foreground text-xs">{countLine(work)}</p>
          {work.altTitles.length > 0 && (
            <p
              className="line-clamp-2 text-muted-foreground text-xs"
              title={work.altTitles.join("\n")}
            >
              {t("sheetAlso", [work.altTitles.join(", ")])}
            </p>
          )}
        </div>
        <FavoriteButton
          work={work}
          onChange={(favorite) =>
            void actions.run({ type: "editWork", id: work.id, patch: { favorite } })
          }
        />
      </div>

      {resume !== null && (
        <div className="flex flex-col gap-2">
          <OpenButton workId={work.id} className="w-full">
            {resume}
          </OpenButton>
          <p className="text-muted-foreground text-xs">{t("sheetCtrl")}</p>
        </div>
      )}

      <ReadingStats work={work} />
      {tab.workId === work.id && tab.peek && <PeekSwitch chapter={tab.chapter} />}
      <StateField work={work} />
      <RatingField work={work} />
      <NoteField workId={work.id} note={work.note} />
      <TagsField work={work} tags={library.tags} />
      <SourceList work={work} sites={library.sites} />
      <ChapterList work={work} />

      {editing ? (
        <EditForm work={work} library={library} tab={tab} onClose={() => setEditing(false)} />
      ) : (
        <Button variant="outline" className="self-start" onClick={() => setEditing(true)}>
          <PencilIcon />
          {t("sheetEdit")}
        </Button>
      )}
      <Button
        variant="ghost"
        size="sm"
        className="self-start text-destructive hover:text-destructive"
        onClick={() => void remove()}
      >
        {t("sheetRemove")}
      </Button>
    </div>
  );
}

function PeekSwitch({ chapter }: { chapter: number | null }) {
  const { actions } = usePanel();
  const id = useId();
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-muted/60 p-3">
      {chapter !== null && <p className="text-sm">{t("sheetPeek", [String(chapter)])}</p>}
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>{t("sheetPeekCount")}</Label>
        <Switch id={id} checked={false} onCheckedChange={(count) => void actions.setPeek(!count)} />
      </div>
    </div>
  );
}

function StateField({ work }: { work: Work }) {
  const { actions } = usePanel();
  const id = useId();
  return (
    <div className="grid grid-cols-[auto_1fr] items-center gap-3">
      <Label htmlFor={id}>{t("formState")}</Label>
      <Select
        value={work.state}
        onValueChange={(value) =>
          void actions.run({
            type: "setState",
            ids: [work.id],
            state: workStateSchema.parse(value),
          })
        }
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper">
          {WORK_STATES.map((state) => (
            <SelectItem key={state} value={state}>
              {t(STATE_KEYS[state])}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function EditForm({
  work,
  library,
  tab,
  onClose,
}: {
  work: Work;
  library: Library;
  tab: TabState;
  onClose: () => void;
}) {
  const { actions } = usePanel();
  const form = useForm({
    resolver: zodResolver(workFormSchema),
    defaultValues: formOfWork(work),
  });
  const save = form.handleSubmit(async (values) => {
    const undo = await actions.run(...commandsToEdit(values, work, library));
    if (undo) {
      actions.notify(t("sheetEdited"), undo);
      onClose();
    }
  });
  return (
    <Form {...form}>
      <form
        aria-label={t("sheetEdit")}
        className="flex flex-col gap-3.5 rounded-lg border p-3"
        onSubmit={(event) => void save(event)}
      >
        <WorkFields form={form} tab={tab} sagas={library.sagas} reading={false} />
        <div className="flex gap-2">
          <Button type="submit" className="flex-1">
            {t("save")}
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("cancel")}
          </Button>
        </div>
      </form>
    </Form>
  );
}
