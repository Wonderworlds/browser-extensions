import { Input } from "@repo/ui/components/input";
import { Label } from "@repo/ui/components/label";
import { Textarea } from "@repo/ui/components/textarea";
import { type ComponentProps, type ReactNode, useId } from "react";
import { parseNumber } from "@/entrypoints/panel/lib/work-form";
import type { Command } from "@/lib/commands";
import { t } from "@/lib/i18n";
import type { Library, Work } from "@/lib/model";
import { useDraft } from "./use-draft";

type Draft = Parameters<typeof useDraft>[0];

/** Text saved as soon as the field is left. `action`: button at its right. */
export function TextField({
  label,
  action,
  multiline = false,
  saved,
  check,
  save,
  ...props
}: Draft & {
  label: string;
  action?: ReactNode;
  multiline?: boolean;
  maxLength?: number;
  placeholder?: string;
  list?: string;
  inputMode?: "decimal" | "url";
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
        <div className="flex gap-2">
          <Input {...common} className="text-sm" />
          {action}
        </div>
      )}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}

export const FieldError = (props: ComponentProps<"p">) => (
  <p role="alert" className="text-destructive text-xs empty:hidden" {...props} />
);

/** Name of the saga, among the known ones or a new one, and volume of the work in it. */
export function SagaFields({
  work,
  library,
  change,
}: {
  work: Work;
  library: Library;
  change: (command: Command) => Promise<boolean>;
}) {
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
