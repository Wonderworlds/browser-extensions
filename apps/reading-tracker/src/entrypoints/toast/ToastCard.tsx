import { Button } from "@repo/ui/components/button";
import { cn } from "@repo/ui/lib/utils";
import { type LucideIcon, XIcon } from "lucide-react";
import { type ComponentProps, type ReactNode, useId } from "react";
import { WorkCover } from "@/components/WorkCover";
import { t } from "@/lib/i18n";
import { undoAndClose, useToast } from "./context";

const TONES = {
  default: "bg-primary text-primary-foreground",
  success: "bg-success-muted text-success",
  warning: "bg-warning-muted text-warning",
} as const;

export function ToastIcon({
  icon: Icon,
  tone = "default",
}: {
  icon: LucideIcon;
  tone?: keyof typeof TONES;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn("flex size-7 shrink-0 items-center justify-center rounded-md", TONES[tone])}
    >
      <Icon className="size-4" />
    </span>
  );
}

export function ToastCover({ title, cover }: { title: string; cover: string | null }) {
  return <WorkCover title={title} cover={cover} className="h-[50px] w-9" />;
}

/** Layout shared by every toast: picture, title, text, content, buttons, close button. */
export function ToastCard({
  picture,
  title,
  text,
  children,
  actions,
}: {
  picture: ReactNode;
  title: string;
  text?: string | undefined;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  const { information, error, close } = useToast();
  const titleId = useId();
  const textId = useId();
  const role = information
    ? { role: "status" }
    : { role: "dialog", "aria-labelledby": titleId, "aria-describedby": text ? textId : undefined };
  return (
    <div {...role} className="flex gap-3 p-3.5">
      {picture}
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h1 id={titleId} className="break-words font-semibold text-sm leading-5">
              {title}
            </h1>
            {text && (
              <p id={textId} className="mt-0.5 text-[13px] text-muted-foreground leading-[1.45]">
                {text}
              </p>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={t("close")}
            onClick={close}
          >
            <XIcon />
          </Button>
        </div>
        {children}
        {error && (
          <p role="alert" className="text-destructive text-xs">
            {error}
          </p>
        )}
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  );
}

/** Button of a toast, disabled while an action is running. */
export function ToastButton(props: ComponentProps<typeof Button>) {
  const { busy } = useToast();
  return <Button type="button" size="sm" disabled={busy} {...props} />;
}

export function UndoButton({ undo }: { undo: string | null }) {
  const { run } = useToast();
  return undo === null ? null : (
    <ToastButton variant="outline" onClick={() => run(() => undoAndClose(undo))}>
      {t("undo")}
    </ToastButton>
  );
}
