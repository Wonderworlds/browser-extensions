import { Button } from "@repo/ui/components/button";
import {
  ArrowLeftIcon,
  PanelRightCloseIcon,
  PanelRightIcon,
  SettingsIcon,
  XIcon,
} from "lucide-react";
import { ListMenu } from "@/components/ListMenu";
import { t } from "@/lib/i18n";
import { isProtected, type ReadingList } from "@/lib/lists";
import { usePanel, type View } from "../lib/use-panel";

const TITLES = {
  work: "panelWorkTitle",
  add: "panelAddTitle",
} as const satisfies Record<Exclude<View["kind"], "library">, string>;

export function PanelHeader({
  view,
  docked,
  onAsk,
}: {
  view: View["kind"];
  docked: boolean;
  /** The password of this list is needed; null when another list was chosen instead. */
  onAsk: (list: ReadingList | null) => void;
}) {
  const { actions, go, tabId, listId } = usePanel();
  return (
    <header className="flex h-13 shrink-0 items-center gap-1 border-b px-3">
      {view !== "library" && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("panelBackToLibrary")}
          title={t("panelBackToLibrary")}
          onClick={() => go({ kind: "library" })}
        >
          <ArrowLeftIcon />
        </Button>
      )}
      <h1 className="min-w-0 flex-1 truncate pl-1 font-semibold text-[15px]">
        {view === "library" ? (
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
        ) : (
          t(TITLES[view])
        )}
      </h1>
      <Button
        variant="outline"
        size="sm"
        disabled={tabId === null}
        onClick={() => void (docked ? actions.undock() : actions.dock())}
      >
        {docked ? <PanelRightCloseIcon /> : <PanelRightIcon />}
        {t(docked ? "panelUndock" : "panelDock")}
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t("panelSettings")}
        title={t("panelSettings")}
        onClick={() => void actions.options("settings")}
      >
        <SettingsIcon />
      </Button>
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
