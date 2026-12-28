import { useStorageItem } from "@repo/extension-kit/react";
import { useEffect, useState } from "react";
import { browser } from "wxt/browser";
import type { Library } from "./model";
import { messaging } from "./protocol";
import { libraryItem, tabStates } from "./storage";
import { EMPTY_TAB, type TabState } from "./tab-state";

/** The library, live. Change it with `messaging.sendMessage("library.run", command)`. */
export function useLibrary(): [library: Library, loaded: boolean] {
  const [library, , loaded] = useStorageItem(libraryItem);
  return [library, loaded];
}

/**
 * Tab shown next to this page: the one that contains it (frame), or the active tab of the window
 * (browser's side panel), followed when the user switches tabs. null until known.
 */
export function useTabId(): number | null {
  const [tabId, setTabId] = useState<number | null>(null);

  useEffect(() => {
    let stopped = false;
    let stop = () => {};
    const start = async () => {
      const own = await messaging.sendMessage("tab.id", undefined);
      if (stopped) {
        return;
      }
      if (own !== null) {
        setTabId(own);
        return;
      }
      const refresh = async () => {
        const [active] = await browser.tabs.query({ active: true, currentWindow: true });
        if (!stopped && active?.id !== undefined) {
          setTabId(active.id);
        }
      };
      const listener = () => void refresh();
      browser.tabs.onActivated.addListener(listener);
      stop = () => browser.tabs.onActivated.removeListener(listener);
      await refresh();
    };
    void start();
    return () => {
      stopped = true;
      stop();
    };
  }, []);

  return tabId;
}

export function useTabState(tabId: number | null): [state: TabState, loaded: boolean] {
  const [states, , loaded] = useStorageItem(tabStates);
  return [(tabId === null ? undefined : states[String(tabId)]) ?? EMPTY_TAB, loaded];
}
