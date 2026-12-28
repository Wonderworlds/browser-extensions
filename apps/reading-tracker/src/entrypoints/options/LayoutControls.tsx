import { Button } from "@repo/ui/components/button";
import { LayoutGridIcon, SquareIcon, TableIcon } from "lucide-react";
import type { ReactNode } from "react";
import { t } from "@/lib/i18n";
import { type LibraryView, MIN_COLUMNS } from "@/lib/storage";

const LAYOUTS = [
  { layout: "table", label: "optLayoutTable", Icon: TableIcon },
  { layout: "cards", label: "optLayoutCards", Icon: LayoutGridIcon },
] as const;

/** Table or cards, and the size of the cards. */
export function LayoutControls({
  view,
  columns,
  most,
  onView,
  children,
}: {
  view: LibraryView;
  /** Cards displayed in a row, and how many fit in the window. */
  columns: number;
  most: number;
  onView: (change: Partial<LibraryView>) => void;
  /** Before the other controls. */
  children?: ReactNode;
}) {
  const size = t("optCardColumns", String(columns));
  return (
    <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
      {children}
      {view.layout === "cards" && most > MIN_COLUMNS && (
        <div className="flex items-center gap-1.5 text-muted-foreground text-xs">
          <LayoutGridIcon aria-hidden="true" className="size-3.5" />
          {/* To the right, bigger cards: fewer in a row. */}
          <input
            type="range"
            min={MIN_COLUMNS}
            max={most}
            step={1}
            value={most + MIN_COLUMNS - columns}
            aria-label={t("optCardSize")}
            aria-valuetext={size}
            title={size}
            className="w-24 cursor-pointer accent-primary"
            onChange={(event) =>
              onView({ columns: most + MIN_COLUMNS - Number(event.target.value) })
            }
          />
          <SquareIcon aria-hidden="true" className="size-4" />
          <span aria-hidden="true" className="w-16 whitespace-nowrap">
            {size}
          </span>
        </div>
      )}
      {/* biome-ignore lint/a11y/useSemanticElements: buttons, not the fields of a form */}
      <div
        role="group"
        aria-label={t("optLayout")}
        className="flex gap-0.5 rounded-lg bg-muted p-0.5"
      >
        {LAYOUTS.map(({ layout, label, Icon }) => (
          <Button
            key={layout}
            variant="ghost"
            size="icon-sm"
            aria-label={t(label)}
            title={t(label)}
            aria-pressed={view.layout === layout}
            className="aria-pressed:bg-background aria-pressed:shadow-xs"
            onClick={() => onView({ layout })}
          >
            <Icon />
          </Button>
        ))}
      </div>
    </div>
  );
}
