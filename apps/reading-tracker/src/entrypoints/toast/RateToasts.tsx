import { Button } from "@repo/ui/components/button";
import { Label } from "@repo/ui/components/label";
import { Textarea } from "@repo/ui/components/textarea";
import { type ReactNode, useId, useState } from "react";
import { ratingText, StarRating } from "@/components/StarRating";
import type { Command } from "@/lib/commands";
import { plural, t } from "@/lib/i18n";
import type { Work } from "@/lib/model";
import { messaging } from "@/lib/protocol";
import { settings } from "@/lib/storage";
import { useToast } from "./context";
import { ToastButton, ToastCard, ToastCover } from "./ToastCard";
import type { ToastProps } from "./types";
import { useAutoClose } from "./use-frame";

const MAX_COMMENT = 2_000;

/** What was answered; "form" while nothing is. */
type Step = "form" | "rated" | "commented" | "off" | "reopened";

export function CaughtUp({ toast }: ToastProps<"caughtUp">) {
  const work = useToast().library.works[toast.workId];
  if (!work) {
    return null;
  }
  const total = work.total ?? 0;
  const given = [work.title, String(total)];
  const text = plural(total, t("rateCaughtUpOne", given), t("rateCaughtUpMany", given));
  return <RateWork work={work} title={t("rateCaughtUp")} text={text} />;
}

/** Offers to rate a work and to comment it. Nothing has to be answered. */
export function RateWork({
  work,
  title,
  text,
  finished = false,
}: {
  work: Work;
  title: string;
  text: string;
  finished?: boolean;
}) {
  const { run, busy, close } = useToast();
  const [step, setStep] = useState<Step>("form");
  const pause = useAutoClose(step !== "form" && !busy, close);

  const change = (command: Command, next: Step) =>
    run(async () => {
      await messaging.sendMessage("library.run", command);
      setStep(next);
      return undefined;
    });
  const setState = (state: "reading" | "done", next: Step) =>
    change({ type: "setState", ids: [work.id], state }, next);
  const setAsking = (askRating: boolean, next: Step) =>
    run(async () => {
      await settings.setValue({ ...(await settings.getValue()), askRating });
      setStep(next);
      return undefined;
    });

  if (step === "form") {
    return (
      <RateForm
        work={work}
        title={title}
        text={text}
        onSave={(patch) =>
          change(
            { type: "editWork", id: work.id, patch },
            "rating" in patch ? "rated" : "commented",
          )
        }
      >
        {finished && (
          <LinkButton onClick={() => setState("reading", "reopened")}>{t("rateReopen")}</LinkButton>
        )}
        <LinkButton onClick={() => setAsking(false, "off")}>{t("rateNever")}</LinkButton>
      </RateForm>
    );
  }
  const answers = {
    rated: [t("rateSaved"), `${ratingText(work.rating)}. ${t("rateSavedText")}`],
    commented: [t("rateCommentSaved"), t("rateSavedText")],
    off: [t("rateOff"), t("rateOffText")],
    reopened: [t("rateReopened"), t("rateReopenedText")],
  } as const satisfies Record<Exclude<Step, "form">, readonly [string, string]>;
  const [said, more] = answers[step];
  const back = () => {
    if (step === "off") {
      setAsking(true, "form");
    } else if (step === "reopened") {
      setState("done", "form");
    } else {
      setStep("form");
    }
  };
  return (
    <div {...pause}>
      <ToastCard
        picture={<ToastCover title={work.title} cover={work.cover} />}
        title={said}
        text={more}
        actions={
          <ToastButton variant="outline" onClick={back}>
            {t(step === "off" || step === "reopened" ? "undo" : "rateChange")}
          </ToastButton>
        }
      />
    </div>
  );
}

function RateForm({
  work,
  title,
  text,
  onSave,
  children,
}: {
  work: Work;
  title: string;
  text: string;
  onSave: (patch: Partial<Pick<Work, "rating" | "note">>) => void;
  children: ReactNode;
}) {
  const { close } = useToast();
  const id = useId();
  /** Not saved yet; undefined when untouched, since the sheet may change them meanwhile. */
  const [rating = work.rating, setRating] = useState<number | null>();
  const [note = work.note, setNote] = useState<string>();
  const patch = {
    ...(rating === work.rating ? {} : { rating }),
    ...(note === work.note ? {} : { note }),
  };
  return (
    <ToastCard
      picture={<ToastCover title={work.title} cover={work.cover} />}
      title={title}
      text={text}
      actions={
        <>
          <ToastButton disabled={Object.keys(patch).length === 0} onClick={() => onSave(patch)}>
            {t("save")}
          </ToastButton>
          <ToastButton variant="outline" onClick={close}>
            {t("toastNotNow")}
          </ToastButton>
          <div className="flex w-full flex-wrap gap-x-4 border-t pt-2">{children}</div>
        </>
      }
    >
      <div className="flex flex-col gap-1">
        <div className="flex items-baseline justify-between gap-2 text-[13px]">
          <span id={`${id}-rating`} className="font-medium">
            {t("rating")} <Optional />
          </span>
          <span role="status" className="text-muted-foreground">
            {ratingText(rating)}
          </span>
        </div>
        <StarRating rating={rating} labelledBy={`${id}-rating`} onChange={setRating} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-note`} className="gap-1 text-[13px]">
          {t("sheetNote")} <Optional />
        </Label>
        <Textarea
          id={`${id}-note`}
          rows={2}
          value={note}
          maxLength={MAX_COMMENT}
          placeholder={t("sheetNotePlaceholder")}
          className="max-h-32 min-h-14 text-sm"
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
    </ToastCard>
  );
}

const Optional = () => <span className="font-normal text-muted-foreground">{t("optional")}</span>;

function LinkButton({ onClick, children }: { onClick: () => void; children: string }) {
  const { busy } = useToast();
  return (
    <Button
      type="button"
      variant="link"
      size="sm"
      disabled={busy}
      className="h-7 px-0 text-muted-foreground text-xs underline"
      onClick={onClick}
    >
      {children}
    </Button>
  );
}
