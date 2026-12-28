import { Button } from "@repo/ui/components/button";
import { ChevronRightIcon } from "lucide-react";
import { memo, type ReactNode } from "react";
import { WorkCover } from "@/components/WorkCover";
import { t } from "@/lib/i18n";
import type { RowView } from "../lib/panel-list";
import { OpenButton } from "./OpenButton";

const MAIN =
  "h-auto min-w-0 flex-1 justify-start gap-3 whitespace-normal rounded-none py-2 pr-0 pl-4 text-left font-normal focus-visible:ring-inset";

/** A click resumes the work; the arrow opens its sheet. `onSelect` serves all the rows. */
export const WorkRow = memo(function WorkRow({
  id,
  title,
  sub,
  cover,
  resume,
  onSelect,
}: RowView & { onSelect: (id: string) => void }) {
  const sheet = t("panelShowWork", [title]);
  const content: ReactNode = (
    <>
      <WorkCover title={title} cover={cover} className="h-14 w-10" />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="truncate font-semibold text-sm">{title}</span>
        <span className="truncate text-[13px] text-muted-foreground">{sub}</span>
      </span>
    </>
  );
  return (
    // Rows out of the screen are not laid out: a library may hold a thousand works.
    <li className="flex items-center border-b [contain-intrinsic-size:auto_73px] [content-visibility:auto]">
      {resume === null ? (
        <Button
          variant="ghost"
          className={MAIN}
          aria-label={`${title}, ${sub}`}
          onClick={() => onSelect(id)}
        >
          {content}
        </Button>
      ) : (
        <OpenButton
          workId={id}
          variant="ghost"
          className={MAIN}
          aria-label={`${resume}, ${title}`}
          title={resume}
        >
          {content}
        </OpenButton>
      )}
      <Button
        variant="ghost"
        size="icon"
        className="mr-1.5 h-14 w-10 shrink-0 text-muted-foreground"
        aria-label={sheet}
        title={sheet}
        onClick={() => onSelect(id)}
      >
        <ChevronRightIcon />
      </Button>
    </li>
  );
});
