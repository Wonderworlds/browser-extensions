import { Button } from "@repo/ui/components/button";
import { cn } from "@repo/ui/lib/utils";
import { ChevronDownIcon, ChevronRightIcon, XIcon } from "lucide-react";
import { type ReactNode, useId } from "react";
import { t } from "@/lib/i18n";

/** Section folded by default: its title, and what it holds in a few words. */
export function Fold({
  title,
  summary = "",
  highlight = false,
  open,
  onToggle,
  onClear,
  children,
}: {
  title: string;
  summary?: string;
  /** The summary tells a choice of the user, not only what is inside. */
  highlight?: boolean;
  open: boolean;
  onToggle: () => void;
  /** Adds a button that forgets the choice. */
  onClear?: (() => void) | undefined;
  children: ReactNode;
}) {
  const id = useId();
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;
  return (
    <section aria-labelledby={id} className="border-t">
      <div className="flex min-h-11 items-center">
        <h3 className="min-w-0 flex-1">
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={open}
            className="w-full justify-start gap-2 px-1 has-[>svg]:px-1"
            onClick={onToggle}
          >
            <Chevron aria-hidden="true" />
            <span id={id}>{title}</span>
            {summary && (
              <span
                title={summary}
                className={cn(
                  "ml-auto min-w-0 truncate pl-2 font-normal text-xs",
                  highlight ? "text-rating" : "text-muted-foreground",
                )}
              >
                {summary}
              </span>
            )}
          </Button>
        </h3>
        {onClear && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("optFilterClear", title)}
            title={t("optFilterClear", title)}
            onClick={onClear}
          >
            <XIcon />
          </Button>
        )}
      </div>
      {open && <div className="-mx-2 px-1 pb-3">{children}</div>}
    </section>
  );
}
