import { Button } from "@repo/ui/components/button";
import { Checkbox } from "@repo/ui/components/checkbox";
import { Input } from "@repo/ui/components/input";
import { Label } from "@repo/ui/components/label";
import { CrosshairIcon } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { WorkPicker } from "@/components/WorkPicker";
import { t } from "@/lib/i18n";
import { suggestWorks } from "@/lib/match";
import { messaging } from "@/lib/protocol";
import type { PickTarget } from "@/lib/tab-state";
import { pickInPage, useToast } from "./context";
import { chaptersBefore } from "./facts";
import { type FieldError, pickedValue, type WorkFields } from "./form";
import { ToastButton, ToastCard } from "./ToastCard";

const AIM_KEYS = {
  title: "toastAimTitle",
  cover: "toastAimCover",
  chapter: "toastAimChapter",
  total: "toastAimTotal",
} as const;
type Aim = keyof typeof AIM_KEYS;

const FIELD_ERRORS = {
  title: "toastTitleMissing",
  chapter: "toastNumberInvalid",
  total: "toastNumberInvalid",
  cover: "toastCoverInvalid",
} as const satisfies Record<FieldError, string>;

const NOTHING_FOUND = {
  title: "toastNoText",
  cover: "toastNoImage",
  chapter: "toastNoNumber",
  total: "toastNoNumber",
  zone: "toastFailed",
} as const satisfies Record<PickTarget, string>;

export const fieldError = (error: FieldError): string => t(FIELD_ERRORS[error]);

/**
 * Texts of a form, filled with the elements targeted in the page. The last element is also used
 * when the frame is displayed again after the targeting.
 */
export function useWorkFields(initial: WorkFields) {
  const { picked } = useToast().state;
  const [fields, setFields] = useState(initial);
  const [appliedAt, setAppliedAt] = useState<number | null>(null);
  const [error, setError] = useState<{ field: PickTarget; text: string } | null>(null);

  if (picked && picked.target !== "zone" && picked.at !== appliedAt) {
    setAppliedAt(picked.at);
    const value = pickedValue(picked);
    if (value === null) {
      setError({ field: picked.target, text: t(NOTHING_FOUND[picked.target]) });
    } else {
      setError(null);
      setFields({ ...fields, [picked.target]: value });
    }
  }

  const change = (field: keyof WorkFields) => (value: string) => {
    setError(null);
    setFields((current) => ({ ...current, [field]: value }));
  };
  const errorOf = (field: PickTarget) => (error?.field === field ? error.text : undefined);
  const refuse = (field: FieldError) => setError({ field, text: fieldError(field) });
  return { fields, change, errorOf, refuse };
}

/** Moves the focus to the field when the user is already in the toast, never from the page. */
export function useFocusInside<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (document.hasFocus()) {
      ref.current?.focus();
    }
  }, []);
  return ref;
}

export function TextField({
  label,
  value,
  onChange,
  aim,
  error,
  placeholder,
  numeric = false,
  focus = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Adds a button that targets the value in the page. */
  aim?: Aim;
  error?: string | undefined;
  placeholder?: string;
  numeric?: boolean;
  focus?: boolean;
}) {
  const { run, busy, state } = useToast();
  const id = useId();
  const ref = useFocusInside<HTMLInputElement>();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id} className="text-[13px]">
        {label}
      </Label>
      <div className="flex gap-1.5">
        <Input
          ref={focus ? ref : undefined}
          id={id}
          type="text"
          inputMode={numeric ? "decimal" : undefined}
          autoComplete="off"
          className="h-8 text-sm"
          value={value}
          placeholder={placeholder}
          aria-invalid={error !== undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
        {aim && (
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label={t(AIM_KEYS[aim])}
            title={t(AIM_KEYS[aim])}
            aria-pressed={state.picking === aim}
            disabled={busy}
            onClick={() => run(() => pickInPage(aim))}
          >
            <CrosshairIcon />
          </Button>
        )}
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-destructive text-xs">
          {error}
        </p>
      )}
    </div>
  );
}

/** "Mark chapters 1 to 11 as read", when chapters come before this one. */
export function PreviousRead({
  chapter,
  checked,
  onChange,
}: {
  chapter: number | null;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  const before = chaptersBefore(chapter);
  if (before < 1) {
    return null;
  }
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} checked={checked} onCheckedChange={(value) => onChange(value === true)} />
      <Label htmlFor={id} className="font-normal text-[13px] leading-snug">
        {before === 1 ? t("toastPreviousOne") : t("toastPrevious", String(before))}
      </Label>
    </div>
  );
}

/** Chooses the work of the library that this page belongs to. */
export function LinkToWork({ picture, onBack }: { picture: ReactNode; onBack: () => void }) {
  const { library, state, run } = useToast();
  const id = useId();
  const { analysis } = state;
  const suggestions = suggestWorks(library, [
    analysis?.title ?? "",
    ...(analysis?.altTitles ?? []),
  ]);
  const link = (workId: string) =>
    run(async () => {
      await messaging.sendMessage("work.link", { workId });
      return undefined;
    });
  return (
    <ToastCard
      picture={picture}
      title={t("toastLinkAsk")}
      text={t("toastLinkText")}
      actions={
        <ToastButton variant="ghost" onClick={onBack}>
          {t("back")}
        </ToastButton>
      }
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={id} className="text-[13px]">
          {t("workPickerLabel")}
        </Label>
        <WorkPicker
          id={id}
          library={library}
          suggestions={suggestions}
          onPick={(work) => link(work.id)}
        />
      </div>
    </ToastCard>
  );
}
