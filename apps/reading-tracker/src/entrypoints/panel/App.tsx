import { useStorageItem } from "@repo/extension-kit/react";
import { Button } from "@repo/ui/components/button";
import { LockIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { UnlockForm } from "@/components/UnlockForm";
import { useLibrary, useListId, useTabId, useTabState } from "@/lib/hooks";
import { t } from "@/lib/i18n";
import { isProtected, listsItem, MAIN_LIST, type ReadingList } from "@/lib/lists";
import type { Library } from "@/lib/model";
import { settings } from "@/lib/storage";
import type { TabState } from "@/lib/tab-state";
import { DOCKS_IN_PAGE } from "@/lib/target";
import { useTheme } from "@/lib/use-theme";
import { AddView } from "./components/AddView";
import { LibraryView } from "./components/LibraryView";
import { PanelHeader } from "./components/PanelHeader";
import { WorkSheet } from "./components/WorkSheet";
import { readDraft, writeDraft } from "./lib/session";
import { type PanelActions, PanelContext, usePanelActions, type View } from "./lib/use-panel";

/** `framed`: displayed inside a page, by the content script or by anyone else. */
export function App({ framed = window.self !== window.top }: { framed?: boolean }) {
  useTheme();
  const tabId = useTabId();
  const [tab, tabLoaded] = useTabState(tabId);
  const listId = useListId(tabId);
  const [library, loaded] = useLibrary(listId);
  const [shown, setShown] = useState(listId);
  const [{ docked }] = useStorageItem(settings);

  if (shown !== listId) {
    setShown(listId);
    if (shown !== null) {
      writeDraft([]); // An import in progress was for the list left.
    }
  }

  // Any site can put this page in a frame and lure the user into clicking: it stays empty unless
  // the user opened the panel in this tab.
  if (framed && (window.parent !== window.top || !(tabLoaded && tab.panelOpen))) {
    return null;
  }
  if (!loaded || listId === null) {
    return null;
  }
  return (
    <Panel
      // Nothing typed or displayed goes from a list to another one.
      key={listId}
      listId={listId}
      library={library}
      tab={tab}
      tabId={tabId}
      framed={framed}
      // In Chrome the docked panel is the browser's own, never a frame.
      docked={!framed || (DOCKS_IN_PAGE && docked)}
    />
  );
}

const REQUEST_MS = 5_000;

/** A work sheet just requested by a toast, an import in progress, or the library. */
function firstView({ panelWork }: TabState): View {
  if (panelWork && Date.now() - panelWork.at < REQUEST_MS) {
    return { kind: "work", workId: panelWork.workId };
  }
  return readDraft() ? { kind: "add", tab: "import" } : { kind: "library" };
}

function Panel({
  listId,
  library,
  tab,
  tabId,
  framed,
  docked,
}: {
  listId: string;
  library: Library;
  tab: TabState;
  tabId: number | null;
  framed: boolean;
  docked: boolean;
}) {
  const [view, setView] = useState<View>(() => firstView(tab));
  const [request, setRequest] = useState(tab.panelWork?.at);
  if (tab.panelWork && tab.panelWork.at !== request) {
    setRequest(tab.panelWork.at);
    setView({ kind: "work", workId: tab.panelWork.workId });
  }
  const [lists] = useStorageItem(listsItem);
  const [asked, setAsked] = useState<ReadingList | null>(null);
  const current = lists.find((list) => list.id === listId);
  const actions = usePanelActions(tabId, listId, framed);
  const panel = useMemo(
    () => ({
      tabId,
      listId,
      framed,
      actions,
      go: (next: View) => {
        if (next.kind !== "add") {
          writeDraft([]); // The user left the import.
        }
        setView(next);
      },
    }),
    [tabId, listId, framed, actions],
  );
  const work = view.kind === "work" ? library.works[view.workId] : undefined;
  // The work of the sheet may be removed from elsewhere.
  const kind = view.kind === "work" && !work ? "library" : view.kind;

  return (
    <PanelContext value={panel}>
      <main className="flex h-dvh min-w-70 flex-col overflow-hidden">
        <PanelHeader
          view={asked ? "library" : kind}
          work={asked ? undefined : work}
          docked={docked}
          onAsk={setAsked}
        />
        {asked ? (
          <Unlock key={asked.id} list={asked} actions={actions} onCancel={() => setAsked(null)} />
        ) : (
          <>
            {kind === "library" && current && isProtected(current) && <OpenBar actions={actions} />}
            {work && <WorkSheet key={work.id} work={work} library={library} tab={tab} />}
            {view.kind === "add" && <AddView library={library} tab={tab} section={view.tab} />}
            {kind === "library" && <LibraryView library={library} tab={tab} />}
          </>
        )}
      </main>
    </PanelContext>
  );
}

function Unlock({
  list,
  actions,
  onCancel,
}: {
  list: ReadingList;
  actions: PanelActions;
  onCancel: () => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 py-10">
      <UnlockForm
        list={list}
        onOpen={(password) => actions.chooseList(list.id, password)}
        onReset={(password) => actions.resetPassword(list.id, password)}
        onCancel={onCancel}
      />
    </div>
  );
}

/** The list shown is protected: it stays open until it is locked. */
function OpenBar({ actions }: { actions: PanelActions }) {
  return (
    <div className="flex min-h-11 shrink-0 items-center gap-2 border-b bg-muted px-4 text-[13px]">
      <span className="flex-1">{t("listOpenBar")}</span>
      <Button variant="outline" size="sm" onClick={() => void actions.chooseList(MAIN_LIST)}>
        <LockIcon />
        {t("listLock")}
      </Button>
    </div>
  );
}
