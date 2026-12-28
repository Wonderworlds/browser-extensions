import { Button } from "@repo/ui/components/button";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@repo/ui/components/form";
import { Input } from "@repo/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/select";
import { CrosshairIcon } from "lucide-react";
import { type ComponentProps, useEffect, useRef } from "react";
import { type UseFormReturn, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { WorkCover } from "@/components/WorkCover";
import { STATE_KEYS } from "@/components/work-text";
import { t } from "@/lib/i18n";
import { type Saga, WORK_STATES, type WorkType } from "@/lib/model";
import type { Picked, TabState } from "@/lib/tab-state";
import { usePanel } from "../lib/use-panel";
import { NEW_SAGA, NO_SAGA, NO_TYPE, type WorkFormValues } from "../lib/work-form";
import { AuthorsField } from "./AuthorsField";

type FormApi = UseFormReturn<WorkFormValues>;
type PickableField = "title" | "cover" | "total";

const PICK_LABELS = {
  title: "formPickTitle",
  cover: "formPickCover",
  total: "formPickTotal",
} as const satisfies Record<PickableField, string>;

/** Value for a field of the form; null when the element targeted has nothing for it. */
function pickedValue(picked: Picked): { field: PickableField; value: string | null } | null {
  switch (picked.target) {
    case "title":
      return { field: "title", value: picked.text.trim() || null };
    case "cover":
      return { field: "cover", value: picked.image };
    case "total":
      return { field: "total", value: picked.number === null ? null : String(picked.number) };
    default:
      return null; // Targeted for something else (toast).
  }
}

/** Fills the form with the elements targeted in the page from now on. */
function usePickedElement(form: FormApi, picked: Picked | null): void {
  const seen = useRef(picked?.at);
  useEffect(() => {
    if (!picked || picked.at === seen.current) {
      return;
    }
    seen.current = picked.at;
    const answer = pickedValue(picked);
    if (answer?.value) {
      form.setValue(answer.field, answer.value, { shouldDirty: true, shouldValidate: true });
    } else if (answer) {
      toast.error(t("formPickNothing"));
    }
  }, [form, picked]);
}

function PickButton({ target, tab }: { target: PickableField; tab: TabState }) {
  const { actions } = usePanel();
  const picking = tab.picking === target;
  if (!tab.analysis) {
    return null; // Nothing can be targeted in a page that is not read.
  }
  return (
    <Button
      type="button"
      variant={picking ? "default" : "outline"}
      size="icon"
      aria-pressed={picking}
      aria-label={t(PICK_LABELS[target])}
      title={t(PICK_LABELS[target])}
      onClick={() => void (picking ? actions.cancelPick() : actions.pick(target))}
    >
      <CrosshairIcon />
    </Button>
  );
}

function TextField({
  form,
  name,
  label,
  pick,
  ...input
}: {
  form: FormApi;
  name: "title" | "cover" | "chapter" | "total" | "sagaTitle" | "volume";
  label: string;
  pick?: TabState;
} & Omit<ComponentProps<typeof Input>, "form" | "name">) {
  return (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem className="min-w-0 content-start">
          <FormLabel>{label}</FormLabel>
          <div className="flex gap-2">
            <FormControl>
              <Input autoComplete="off" className="text-sm" {...input} {...field} />
            </FormControl>
            {pick && (name === "title" || name === "cover" || name === "total") && (
              <PickButton target={name} tab={pick} />
            )}
          </div>
          <FormMessage className="text-xs" />
        </FormItem>
      )}
    />
  );
}

function SelectField({
  form,
  name,
  label,
  options,
}: {
  form: FormApi;
  name: "state" | "saga" | "type";
  label: string;
  options: readonly (readonly [value: string, label: string])[];
}) {
  return (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem className="min-w-0 content-start">
          <FormLabel>{label}</FormLabel>
          <Select value={field.value} onValueChange={field.onChange}>
            <FormControl>
              <SelectTrigger className="w-full min-w-0">
                <SelectValue />
              </SelectTrigger>
            </FormControl>
            <SelectContent position="popper">
              {options.map(([value, text]) => (
                <SelectItem key={value} value={value}>
                  {text}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormItem>
      )}
    />
  );
}

/**
 * Fields of a work. `reading`: also the state and the last chapter read, when the work is added
 * (its sheet has its own controls for them).
 */
export function WorkFields({
  form,
  tab,
  sagas,
  types = [],
  reading,
}: {
  form: FormApi;
  tab: TabState;
  sagas: readonly Saga[];
  /** Given when the work is added. */
  types?: readonly WorkType[];
  reading: boolean;
}) {
  usePickedElement(form, tab.picked);
  const [title, cover, saga] = useWatch({
    control: form.control,
    name: ["title", "cover", "saga"],
  });
  const sagaField = (
    <SelectField
      form={form}
      name="saga"
      label={t("formSaga")}
      options={[
        [NO_SAGA, t("formSagaNone")],
        ...sagas.map((item) => [item.id, item.title] as const),
        [NEW_SAGA, t("formSagaNew")],
      ]}
    />
  );
  const totalField = (
    <TextField
      form={form}
      name="total"
      label={t("formTotal")}
      pick={tab}
      inputMode="decimal"
      placeholder={t("formTotalUnknown")}
    />
  );
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex gap-3">
        <WorkCover title={title} cover={URL.canParse(cover) ? cover : null} className="h-25 w-18" />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <TextField
            form={form}
            name="cover"
            label={t("formCover")}
            pick={tab}
            inputMode="url"
            placeholder={t("formCoverPlaceholder")}
          />
          <p className="text-muted-foreground text-xs">{t("formCoverHelp")}</p>
        </div>
      </div>
      <TextField form={form} name="title" label={t("formTitle")} pick={tab} maxLength={500} />
      <AuthorsField form={form} />
      <div className="grid grid-cols-2 gap-3">
        {reading && (
          <TextField
            form={form}
            name="chapter"
            label={t("formChapter")}
            inputMode="decimal"
            placeholder="0"
          />
        )}
        {totalField}
        {reading && (
          <SelectField
            form={form}
            name="state"
            label={t("formState")}
            options={WORK_STATES.map((state) => [state, t(STATE_KEYS[state])] as const)}
          />
        )}
        {types.length > 0 && (
          <SelectField
            form={form}
            name="type"
            label={t("type")}
            options={[
              ...types.map((type) => [type.id, type.name] as const),
              [NO_TYPE, t("typeNone")],
            ]}
          />
        )}
        {sagaField}
      </div>
      {saga !== NO_SAGA && (
        <div className="grid grid-cols-[1fr_5.25rem] gap-3 rounded-lg bg-muted/60 p-3">
          {saga === NEW_SAGA ? (
            <TextField
              form={form}
              name="sagaTitle"
              label={t("formSagaName")}
              placeholder={t("formSagaName")}
              maxLength={500}
            />
          ) : (
            <p className="self-center truncate font-semibold text-sm">
              {sagas.find((item) => item.id === saga)?.title}
            </p>
          )}
          <TextField form={form} name="volume" label={t("formVolume")} inputMode="decimal" />
        </div>
      )}
    </div>
  );
}
