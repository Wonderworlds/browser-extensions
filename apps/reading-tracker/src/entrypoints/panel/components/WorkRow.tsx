import { Progress } from "@repo/ui/components/progress";
import { cn } from "@repo/ui/lib/utils";
import { ChevronDownIcon, ChevronUpIcon, HeartIcon, PlayIcon } from "lucide-react";
import { memo } from "react";
import { WorkCover } from "@/components/WorkCover";
import { t } from "@/lib/i18n";
import type { RowView } from "../lib/units";
import { OpenButton } from "./OpenButton";

interface WorkRowProps extends RowView {
  /** Work inside an expanded saga. */
  nested?: boolean;
  /** The row is a saga: `onSelect` expands it. */
  expanded?: boolean | undefined;
  /** Receives `selectId`: the same function serves all rows, so that `memo` works. */
  onSelect: (id: string) => void;
  selectId: string;
}

export const WorkRow = memo(function WorkRow({
  id,
  title,
  sub,
  cover,
  favorite,
  percent,
  reach,
  resume,
  nested = false,
  expanded,
  onSelect,
  selectId,
}: WorkRowProps) {
  const isSaga = expanded !== undefined;
  const label = isSaga
    ? t(expanded ? "panelSagaClose" : "panelSagaOpen", [title])
    : t("panelShowWork", [title]);
  const Chevron = expanded ? ChevronUpIcon : ChevronDownIcon;
  return (
    // Rows out of the screen are not laid out: a library may hold a thousand works.
    <li
      className={cn(
        "flex items-center gap-2 border-b py-1.5 [contain-intrinsic-size:auto_77px] [content-visibility:auto]",
        nested && "pl-4.5",
      )}
    >
      <button
        type="button"
        aria-label={[label, sub, ...(favorite ? [t("favorite")] : [])].join(", ")}
        aria-expanded={expanded}
        onClick={() => onSelect(selectId)}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-md py-1 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
      >
        <WorkCover title={title} cover={cover} className={cn(nested && "h-10 w-7")} />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-semibold text-sm">{title}</span>
            {favorite && (
              <HeartIcon
                aria-hidden="true"
                className="size-3 shrink-0 fill-favorite text-favorite"
              />
            )}
          </span>
          <span className="flex items-center gap-1 text-muted-foreground text-xs">
            <span className="truncate">{sub}</span>
            {isSaga && <Chevron className="size-3.5 shrink-0" />}
          </span>
          {percent !== null && (
            <Progress
              aria-hidden="true"
              value={percent}
              reach={reach ?? percent}
              tone={percent === 100 ? "success" : "default"}
            />
          )}
        </span>
      </button>
      {resume !== null && (
        <OpenButton
          workId={id}
          variant="secondary"
          size="icon"
          aria-label={`${resume}, ${title}`}
          title={resume}
        >
          <PlayIcon />
        </OpenButton>
      )}
    </li>
  );
});
