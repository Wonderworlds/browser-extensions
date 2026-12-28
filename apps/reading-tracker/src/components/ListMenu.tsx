import { useStorageItem } from "@repo/extension-kit/react";
import { Button } from "@repo/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@repo/ui/components/dropdown-menu";
import { ChevronDownIcon } from "lucide-react";
import { t } from "@/lib/i18n";
import { listName, listsItem, MAIN_LIST } from "@/lib/lists";

/** Name of the list shown by the window, which opens the choice of another one. */
export function ListMenu({
  listId,
  onChoose,
  onManage,
}: {
  listId: string;
  onChoose: (listId: string) => void;
  onManage: () => void;
}) {
  const [lists] = useStorageItem(listsItem);
  const current = lists.find((list) => list.id === listId);
  const name = current ? listName(current) : "";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="max-w-full gap-1 px-1.5 font-semibold text-[15px]"
          aria-label={t("listChange", name)}
          title={name}
        >
          <span className="truncate">{name}</span>
          <ChevronDownIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="text-muted-foreground text-xs">
          {t("listOfWindow")}
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup value={listId} onValueChange={onChoose}>
          {lists.map((list) => (
            <DropdownMenuRadioItem key={list.id} value={list.id}>
              <span className="min-w-0">
                <span className="block truncate">{listName(list)}</span>
                {list.id === MAIN_LIST && (
                  <span className="block text-muted-foreground text-xs">{t("listDefault")}</span>
                )}
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onManage}>{t("listManage")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
