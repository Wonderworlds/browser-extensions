import { Button } from "@repo/ui/components/button";
import { cn } from "@repo/ui/lib/utils";
import {
  ArrowLeftIcon,
  type LucideIcon,
  PanelRightCloseIcon,
  PanelRightIcon,
  PlusIcon,
  SettingsIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { HoverLabel } from "@/components/HoverLabel";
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
            // Makes room for the name of an icon: the arrow stays.
            className="min-w-9 shrink justify-start overflow-hidden"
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
      <HeaderActions view={view} work={work} docked={docked} />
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

function HeaderActions({
  view,
  work,
  docked,
}: {
  view: View["kind"];
  work: Work | undefined;
  docked: boolean;
}) {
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
    <div className="flex shrink-0 items-center gap-0.5">
      {work && (
        <IconAction
          icon={Trash2Icon}
          label={t("sheetRemove")}
          className="hover:text-destructive focus-visible:text-destructive"
          onClick={() => void remove(work)}
        />
      )}
      <IconAction
        icon={docked ? PanelRightCloseIcon : PanelRightIcon}
        label={t(docked ? "panelUndock" : "panelDock")}
        disabled={tabId === null}
        onClick={() => void (docked ? actions.undock() : actions.dock())}
      />
      {view !== "add" && (
        <IconAction
          icon={PlusIcon}
          label={t("panelAdd")}
          iconOnly
          onClick={() => go({ kind: "add", tab: "work" })}
        />
      )}
      <IconAction
        icon={SettingsIcon}
        label={t("panelSettings")}
        iconOnly
        onClick={() => void actions.options("settings")}
      />
    </div>
  );
}

/** An icon, which widens to show its name, unless it speaks for itself (`iconOnly`). */
function IconAction({
  icon: Icon,
  label,
  iconOnly = false,
  className,
  ...props
}: {
  icon: LucideIcon;
  label: string;
  iconOnly?: boolean;
  className?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      className={cn("group gap-0 px-2", className)}
      {...(iconOnly ? { "aria-label": label, title: label } : {})}
      {...props}
    >
      <Icon aria-hidden="true" />
      {!iconOnly && <HoverLabel>{label}</HoverLabel>}
    </Button>
  );
}
