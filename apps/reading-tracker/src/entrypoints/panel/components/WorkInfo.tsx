import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { ChoiceButtons } from "@/components/ChoiceButtons";
import { SagaFields, TextField } from "@/components/edit-fields";
import { Versions } from "@/components/Versions";
import { parseAuthors } from "@/entrypoints/options/library-view";
import type { Command } from "@/lib/commands";
import { t } from "@/lib/i18n";
import { type Library, type Work, webUrl } from "@/lib/model";
import { maxRead } from "@/lib/progress";
import type { Picked, TabState } from "@/lib/tab-state";
import { knownType } from "@/lib/work-types";
import { usePanel } from "../lib/use-panel";
import { parseNumber } from "../lib/work-form";
import { SourceList } from "./SourceList";
import { TagsField } from "./TagsField";
import { type PickableField, PickButton, pickedValue } from "./WorkFields";

/** What describes the work. Each field is saved as soon as it is left. */
export function WorkInfo({ work, library, tab }: { work: Work; library: Library; tab: TabState }) {
  const { actions, go } = usePanel();
  const change = async (command: Command, message = t("optSaved")) => {
    const undo = await actions.run(command);
    if (undo !== null) {
      actions.notify(message, undo);
    }
    return undo !== null;
  };
  const edit = (patch: Extract<Command, { type: "editWork" }>["patch"]) =>
    change({ type: "editWork", id: work.id, patch });

  const checks = {
    title: (text: string) => (text.trim() ? null : t("optTitleMissing")),
    cover: (text: string) =>
      !text.trim() || webUrl.safeParse(text.trim()).success ? null : t("formCoverInvalid"),
    total: (text: string) => {
      const total = parseNumber(text);
      if (total === null) {
        return text.trim() ? t("formNumberInvalid") : null;
      }
      return total < maxRead(work) ? t("formTotalTooSmall") : null;
    },
  };
  const saves = {
    title: (title: string) => edit({ title }),
    cover: (cover: string) => edit({ cover: cover || null }),
    total: (total: string) => edit({ total: parseNumber(total) }),
  };
  usePicked(tab.picked, (field, value) => {
    const wrong = checks[field](value);
    if (wrong === null) {
      void saves[field](value);
    } else {
      toast.error(wrong);
    }
  });

  return (
    <div className="flex flex-col gap-4">
      <TextField
        label={t("formTitle")}
        saved={work.title}
        maxLength={500}
        check={checks.title}
        save={saves.title}
        action={<PickButton target="title" tab={tab} />}
      />
      <TextField
        label={t("formAuthors")}
        saved={(work.authors ?? []).join(", ")}
        placeholder={t("optAuthorsHint")}
        save={(text) => edit({ authors: parseAuthors(text) })}
      />
      <SagaFields work={work} library={library} change={change} />
      <div className="flex flex-col gap-2">
        <span className="font-medium text-sm">{t("type")}</span>
        <ChoiceButtons
          label={t("type")}
          options={[
            ...library.types.map(({ id, name }) => [id, name] as const),
            [null, t("typeNone")] as const,
          ]}
          value={knownType(library.types, work.typeId)}
          onChoose={(typeId) => void change({ type: "setType", ids: [work.id], typeId })}
        />
      </div>
      <Versions
        work={work}
        library={library}
        run={change}
        onOpen={(version) => go({ kind: "work", workId: version.id })}
      />
      <TagsField work={work} tags={library.tags} />
      <TextField
        label={t("optLastChapter")}
        saved={work.total === null ? "" : String(work.total)}
        placeholder={t("formTotalUnknown")}
        inputMode="decimal"
        check={checks.total}
        save={saves.total}
        action={<PickButton target="total" tab={tab} />}
      />
      <TextField
        label={t("formCover")}
        saved={work.cover ?? ""}
        placeholder={t("formCoverPlaceholder")}
        inputMode="url"
        check={checks.cover}
        save={saves.cover}
        action={<PickButton target="cover" tab={tab} />}
      />
      <SourceList work={work} sites={library.sites} />
      {work.altTitles.length > 0 && (
        <p className="text-muted-foreground text-xs">
          {t("sheetAlso", [work.altTitles.join(", ")])}
        </p>
      )}
    </div>
  );
}

/** Calls `onPick` with each element targeted in the page from now on. */
function usePicked(picked: Picked | null, onPick: (field: PickableField, value: string) => void) {
  const seen = useRef(picked?.at);
  const latest = useRef(onPick);
  useEffect(() => {
    latest.current = onPick;
  });
  useEffect(() => {
    if (!picked || picked.at === seen.current) {
      return;
    }
    seen.current = picked.at;
    const answer = pickedValue(picked);
    if (answer?.value) {
      latest.current(answer.field, answer.value);
    } else if (answer) {
      toast.error(t("formPickNothing"));
    }
  }, [picked]);
}
