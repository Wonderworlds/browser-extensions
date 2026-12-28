import { Button } from "@repo/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@repo/ui/components/dropdown-menu";
import { ChevronDownIcon, LayersIcon } from "lucide-react";
import { type MessageKey, t } from "@/lib/i18n";
import type { Library } from "@/lib/model";
import { GROUPINGS, type GroupBy } from "@/lib/storage";
import { countGroups } from "./work-sections";

const LABELS = {
  none: "optGroupNone",
  saga: "optGroupSaga",
  author: "optGroupAuthor",
} as const satisfies Record<GroupBy, MessageKey>;

/** Chooses what the works are grouped by, in the table as in the cards. */
export function GroupMenu({
  library,
  value,
  onChange,
  allFolded,
  onFoldAll,
}: {
  library: Library;
  value: GroupBy;
  onChange: (value: GroupBy) => void;
  allFolded: boolean;
  onFoldAll: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={value === "none" ? "outline" : "secondary"} size="sm">
          <LayersIcon aria-hidden="true" />
          {t("optGrouping", t(LABELS[value]))}
          <ChevronDownIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next) => {
            const by = GROUPINGS.find((one) => one === next);
            if (by) {
              onChange(by);
            }
          }}
        >
          {GROUPINGS.map((by) => (
            <DropdownMenuRadioItem key={by} value={by}>
              {t(LABELS[by])}{" "}
              {by !== "none" && (
                <span className="ml-auto text-muted-foreground text-xs tabular-nums">
                  {countGroups(library, by)}
                </span>
              )}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {value !== "none" && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onFoldAll}>
              {t(allFolded ? "optUnfoldAll" : "optFoldAll")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
