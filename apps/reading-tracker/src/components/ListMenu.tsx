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
import { ChevronDownIcon, LockIcon } from "lucide-react";
import { t } from "@/lib/i18n";
import { isProtected, listName, listsItem, MAIN_LIST, type ReadingList } from "@/lib/lists";

function detailOf(list: ReadingList, isOpen: boolean): string | null {
  if (list.id === MAIN_LIST) {
    return t("listDefault");
  }
  if (!isProtected(list)) {
    return null;
  }
  return t(isOpen ? "listOpenHere" : "listLocked");
}

/** Name of the list shown by the window, which opens the choice of another one. */
export function ListMenu({
  listId,
  onChoose,
  onManage,
}: {
  listId: string;
  /** Another list than the current one. A protected one is not open yet. */
  onChoose: (list: ReadingList) => void;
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
        <DropdownMenuRadioGroup
          value={listId}
          onValueChange={(chosen) => {
            const list = lists.find((item) => item.id === chosen);
            if (list && chosen !== listId) {
              onChoose(list);
            }
          }}
        >
          {lists.map((list) => {
            const detail = detailOf(list, list.id === listId);
            return (
              <DropdownMenuRadioItem key={list.id} value={list.id}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{listName(list)}</span>
                  {detail && <span className="block text-muted-foreground text-xs">{detail}</span>}
                </span>
                {isProtected(list) && list.id !== listId && <LockIcon aria-hidden="true" />}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onManage}>{t("listManage")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
