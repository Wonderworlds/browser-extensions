import { Badge } from "@repo/ui/components/badge";
import { Button } from "@repo/ui/components/button";
import { Input } from "@repo/ui/components/input";
import { Label } from "@repo/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/select";
import { Textarea } from "@repo/ui/components/textarea";
import { XIcon } from "lucide-react";
import { type ComponentProps, useId, useState } from "react";
import { WorkCover } from "@/components/WorkCover";
import { STATE_KEYS } from "@/components/work-text";
import { parseNumber } from "@/entrypoints/panel/lib/work-form";
import { hostOf } from "@/entrypoints/toast/facts";
import type { Command } from "@/lib/commands";
import { getLanguage, t } from "@/lib/i18n";
import { type Library, WORK_STATES, type Work, workStateSchema } from "@/lib/model";
import { maxRead } from "@/lib/progress";
import { tagValue } from "@/lib/text";
import { runCommand } from "./actions";
import { parseAuthors, relativeDay, sortTags } from "./library-view";
import { useDraft } from "./use-draft";

const change = (command: Command) => runCommand(command, t("optSaved"));

/** Expanded row: every field of the work, saved as soon as it is left. */
export function WorkDetails({ work, library }: { work: Work; library: Library }) {
  const edit = (patch: Extract<Command, { type: "editWork" }>["patch"]) =>
    change({ type: "editWork", id: work.id, patch });
  return (
    <section aria-label={t("optDetails", work.title)}>
      <div className="flex flex-wrap gap-6">
        <WorkCover title={work.title} cover={work.cover} className="h-33 w-23 rounded-lg" />
        <div className="flex min-w-0 flex-[1.25_1_16rem] flex-col gap-3.5">
          <TextField
            label={t("formTitle")}
            saved={work.title}
            maxLength={500}
            check={(text) => (text.trim() ? null : t("optTitleMissing"))}
            save={(title) => edit({ title })}
          />
          <TextField
            label={t("formAuthors")}
            saved={(work.authors ?? []).join(", ")}
            placeholder={t("optAuthorsHint")}
            save={(text) => edit({ authors: parseAuthors(text) })}
          />
        </div>
        <div className="flex min-w-0 flex-[1.2_1_18rem] flex-col gap-3.5">
          <div className="flex flex-wrap gap-3.5">
            <StateField work={work} />
            <ProgressFields work={work} />
          </div>
          <SagaFields work={work} library={library} />
          <TagsField work={work} library={library} />
          <TextField
            label={t("sheetNote")}
            saved={work.note}
            multiline
            maxLength={2_000}
            placeholder={t("sheetNotePlaceholder")}
            save={(note) => edit({ note })}
          />
        </div>
        <SiteLinks work={work} library={library} />
      </div>
      <footer className="mt-4 flex items-center gap-3 border-t pt-3 text-muted-foreground text-sm">
        <p>{t("optAutoSaved")}</p>
        <Button
          variant="ghost"
          size="sm"
          className="ml-auto text-destructive hover:text-destructive"
          onClick={() =>
            void runCommand({ type: "removeWorks", ids: [work.id] }, t("optRemovedOne", "1"))
          }
        >
          {t("optRemoveWork")}
        </Button>
      </footer>
    </section>
  );
}

type Draft = Parameters<typeof useDraft>[0];

function TextField({
  label,
  multiline = false,
  saved,
  check,
  save,
  ...props
}: Draft & {
  label: string;
  multiline?: boolean;
  maxLength?: number;
  placeholder?: string;
  list?: string;
}) {
  const id = useId();
  const { field, error } = useDraft({ saved, check, save });
  const common = {
    id,
    autoComplete: "off",
    "aria-invalid": error !== null,
    "aria-describedby": `${id}-error`,
    ...props,
    ...field,
  };
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {multiline ? (
        <Textarea {...common} className="min-h-15 text-sm" />
      ) : (
        <Input {...common} className="text-sm" />
      )}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}

const FieldError = (props: ComponentProps<"p">) => (
  <p role="alert" className="text-destructive text-xs empty:hidden" {...props} />
);

function StateField({ work }: { work: Work }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{t("formState")}</Label>
      <Select
        value={work.state}
        onValueChange={(value) =>
          void change({ type: "setState", ids: [work.id], state: workStateSchema.parse(value) })
        }
      >
        <SelectTrigger id={id} className="w-36">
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

function ProgressFields({ work }: { work: Work }) {
  const id = useId();
  const read = useDraft({
    saved: String(maxRead(work)),
    check: (text) => {
      const chapter = parseNumber(text);
      if (chapter === null) {
        return t("formNumberInvalid");
      }
      return work.total !== null && chapter > work.total
        ? t("sheetFixError", String(work.total))
        : null;
    },
    save: (text) =>
      change({ type: "setReadThrough", id: work.id, chapter: parseNumber(text) ?? 0 }),
  });
  const total = useDraft({
    saved: work.total === null ? "" : String(work.total),
    check: (text) => {
      const chapter = parseNumber(text);
      if (chapter === null) {
        return text.trim() ? t("formNumberInvalid") : null;
      }
      return chapter < maxRead(work) ? t("formTotalTooSmall") : null;
    },
    save: (text) => change({ type: "editWork", id: work.id, patch: { total: parseNumber(text) } }),
  });
  const error = read.error ?? total.error;
  const common = {
    inputMode: "decimal",
    autoComplete: "off",
    className: "w-20 text-foreground text-sm",
    "aria-describedby": `${id}-error`,
  } as const;
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{t("optReadUpTo")}</Label>
      <div className="flex items-center gap-2 text-muted-foreground text-sm">
        <Input {...common} id={id} aria-invalid={read.error !== null} {...read.field} />
        {t("optReadOutOf")}
        <Input
          {...common}
          aria-label={t("optLastChapter")}
          placeholder="?"
          aria-invalid={total.error !== null}
          {...total.field}
        />
      </div>
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}

/** Name of the saga, among the known ones or a new one, and volume of the work in it. */
function SagaFields({ work, library }: { work: Work; library: Library }) {
  const id = useId();
  const title = library.sagas.find((saga) => saga.id === work.saga?.id)?.title ?? "";
  const volume = work.saga?.volume ?? null;
  const save = (next: { title: string; volume: number | null }) =>
    change({ type: "setSaga", id: work.id, newId: crypto.randomUUID(), ...next });
  return (
    <div className="flex gap-3.5">
      <div className="min-w-0 flex-1">
        <TextField
          label={t("formSaga")}
          saved={title}
          maxLength={500}
          placeholder={t("formSagaNone")}
          list={`${id}-sagas`}
          save={(text) => save({ title: text, volume })}
        />
        <datalist id={`${id}-sagas`}>
          {library.sagas.map((saga) => (
            <option key={saga.id} value={saga.title} />
          ))}
        </datalist>
      </div>
      {title && (
        <div className="w-20">
          <TextField
            label={t("formVolume")}
            saved={volume === null ? "" : String(volume)}
            check={(text) =>
              text.trim() && parseNumber(text) === null ? t("formNumberInvalid") : null
            }
            save={(text) => save({ title, volume: parseNumber(text) })}
          />
        </div>
      )}
    </div>
  );
}

function TagsField({ work, library }: { work: Work; library: Library }) {
  const id = useId();
  const [text, setText] = useState("");
  const labels = new Map(library.tags.map((tag) => [tag.value, tag.label]));
  const tag = (add: string[], remove: string[]) =>
    change({ type: "tagWorks", ids: [work.id], add, remove });
  const submit = async () => {
    if (tagValue(text) && (await tag([text.trim()], []))) {
      setText("");
    }
  };
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{t("optColTags")}</Label>
      <ul className="flex flex-wrap items-center gap-1.5">
        {work.tags.map((value) => {
          const label = labels.get(value) ?? value;
          return (
            <li key={value} className="min-w-0">
              <Badge variant="secondary" className="max-w-full py-1 pr-1 pl-2.5">
                <span className="truncate">{label}</span>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="size-5 rounded-full"
                  aria-label={t("sheetTagRemove", label)}
                  onClick={() => void tag([], [value])}
                >
                  <XIcon />
                </Button>
              </Badge>
            </li>
          );
        })}
        <li>
          <Input
            id={id}
            list={`${id}-tags`}
            autoComplete="off"
            maxLength={100}
            placeholder={t("optTagAdd")}
            className="h-8 w-36 rounded-full text-sm"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                void submit();
              } else if (event.key === "Escape") {
                setText("");
              }
            }}
            onBlur={() => void submit()}
          />
          <datalist id={`${id}-tags`}>
            {sortTags(library.tags)
              .filter(({ value }) => !work.tags.includes(value))
              .map(({ value, label }) => (
                <option key={value} value={label} />
              ))}
          </datalist>
        </li>
      </ul>
    </div>
  );
}

/** Links to the page of the work, in a new tab: the library stays open. */
function SiteLinks({ work, library }: { work: Work; library: Library }) {
  const names = new Map(library.sites.map((site) => [site.id, site.name]));
  const sources = work.sources.toSorted((a, b) => (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0));
  return (
    <div className="min-w-0 flex-[1_1_14rem]">
      <h3 className="mb-1.5 font-medium text-sm leading-none">{t("optColSites")}</h3>
      {sources.length === 0 && <p className="text-muted-foreground text-xs">{t("sheetNoSite")}</p>}
      <ul>
        {sources.map(({ siteId, key, url, lastReadAt }) => {
          const name = names.get(siteId) ?? hostOf(url);
          return (
            <li key={`${siteId} ${key}`} className="flex min-h-7 items-center gap-2">
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                title={t("optSiteVisit", [work.title, name])}
                className="min-w-0 flex-1 truncate rounded-sm text-sm underline underline-offset-4 outline-none hover:text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                {name}
              </a>
              <span className="text-muted-foreground text-xs">
                {lastReadAt === null
                  ? t("optNever")
                  : relativeDay(lastReadAt, Date.now(), getLanguage())}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
