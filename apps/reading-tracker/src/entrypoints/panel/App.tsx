import { useStorageItem } from "@repo/extension-kit/react";
import { useMemo, useState } from "react";
import { useLibrary, useListId, useTabId, useTabState } from "@/lib/hooks";
import type { Library } from "@/lib/model";
import { settings } from "@/lib/storage";
import type { TabState } from "@/lib/tab-state";
import { useTheme } from "@/lib/use-theme";
import { AddView } from "./components/AddView";
import { LibraryView } from "./components/LibraryView";
import { PanelHeader } from "./components/PanelHeader";
import { WorkSheet } from "./components/WorkSheet";
import { readDraft, writeDraft } from "./lib/session";
import { PanelContext, usePanelActions, type View } from "./lib/use-panel";

/** `framed`: displayed inside a page, by the content script or by anyone else. */
export function App({ framed = window.self !== window.top }: { framed?: boolean }) {
  useTheme();
  const tabId = useTabId();
  const [tab, tabLoaded] = useTabState(tabId);
  const listId = useListId(tabId);
  const [library, loaded] = useLibrary(listId);
  const [{ docked }] = useStorageItem(settings);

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
      docked={!framed || (Boolean(import.meta.env.FIREFOX) && docked)}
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
        <PanelHeader view={kind} docked={docked} />
        {work && <WorkSheet key={work.id} work={work} library={library} tab={tab} />}
        {view.kind === "add" && <AddView library={library} tab={tab} section={view.tab} />}
        {kind === "library" && <LibraryView library={library} tab={tab} />}
      </main>
    </PanelContext>
  );
}
