import { Button } from "@repo/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@repo/ui/components/dropdown-menu";
import {
  ArrowLeftIcon,
  EllipsisIcon,
  PanelRightCloseIcon,
  PanelRightIcon,
  PlusIcon,
  SettingsIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { ListMenu } from "@/components/ListMenu";
import { t } from "@/lib/i18n";
import { isProtected, type ReadingList } from "@/lib/lists";
import type { Work } from "@/lib/model";
import { usePanel, type View } from "../lib/use-panel";

export function PanelHeader({
  view,
  work,
  docked,
  onAsk,
}: {
  view: View["kind"];
  /** The work whose sheet is open. */
  work: Work | undefined;
  docked: boolean;
  /** The password of this list is needed; null when another list was chosen instead. */
  onAsk: (list: ReadingList | null) => void;
}) {
  const { actions, go, listId } = usePanel();
  return (
    <header className="flex h-13 shrink-0 items-center gap-1 border-b px-3">
      {view === "library" ? (
        <h1 className="min-w-0 flex-1 truncate pl-1 font-semibold text-[15px]">
          <ListMenu
            listId={listId}
            onChoose={(list) => {
              onAsk(isProtected(list) ? list : null);
              if (!isProtected(list)) {
                void actions.chooseList(list.id);
              }
            }}
            onManage={() => void actions.options("settings")}
          />
        </h1>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            aria-label={t("panelBackToLibrary")}
            title={t("panelBackToLibrary")}
            onClick={() => go({ kind: "library" })}
          >
            <ArrowLeftIcon />
            {t("panelBack")}
          </Button>
          {view === "add" && (
            <h1 className="truncate font-semibold text-[15px]">{t("panelAddTitle")}</h1>
          )}
        </div>
      )}
      <MoreMenu work={work} docked={docked} />
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t("panelClose")}
        title={t("panelClose")}
        onClick={() => void actions.close()}
      >
        <XIcon />
      </Button>
    </header>
  );
}

function MoreMenu({ work, docked }: { work: Work | undefined; docked: boolean }) {
  const { actions, framed, go, tabId } = usePanel();
  const remove = async ({ id, title }: Work) => {
    const undo = await actions.run({ type: "removeWorks", ids: [id] });
    if (undo === null) {
      return;
    }
    go({ kind: "library" });
    if (!framed) {
      // The page next to the side panel may not be followed, and then shows no toast.
      actions.notify(t("sheetRemoved", [title]), undo);
    }
    await actions.showInPage({ kind: "removed", title, undo });
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={t("panelMore")} title={t("panelMore")}>
          <EllipsisIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem
          disabled={tabId === null}
          onSelect={() => void (docked ? actions.undock() : actions.dock())}
        >
          {docked ? <PanelRightCloseIcon /> : <PanelRightIcon />}
          {t(docked ? "panelUndock" : "panelDock")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => go({ kind: "add", tab: "work" })}>
          <PlusIcon />
          {t("panelAdd")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void actions.options("settings")}>
          <SettingsIcon />
          {t("panelSettings")}
        </DropdownMenuItem>
        {work && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => void remove(work)}>
              <Trash2Icon />
              {t("sheetRemove")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
