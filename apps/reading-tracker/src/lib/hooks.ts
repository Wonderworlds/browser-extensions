import { createLogger } from "@repo/extension-kit/logger";
import { useStorageItem } from "@repo/extension-kit/react";
import { useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { libraryItemOf, listsItem, MAIN_LIST, windowListsItem } from "./lists";
import type { Library } from "./model";
import { messaging } from "./protocol";
import { tabStates } from "./storage";
import { EMPTY_TAB, type TabState } from "./tab-state";

const log = createLogger("lists");

/**
 * List shown by the window of a tab, live; null until known. Without `tabId`, the window of this
 * page itself.
 */
export function useListId(tabId?: number | null): string | null {
  const [lists, , loaded] = useStorageItem(listsItem);
  const [windows] = useStorageItem(windowListsItem);
  const [listId, setListId] = useState<string | null>(null);
  const alone = lists.length === 1;

  // biome-ignore lint/correctness/useExhaustiveDependencies: asked again when a window changes its list
  useEffect(() => {
    if (!loaded || tabId === null) {
      return;
    }
    if (alone) {
      setListId(MAIN_LIST);
      return;
    }
    let stopped = false;
    messaging
      .sendMessage("list.current", tabId === undefined ? {} : { tabId })
      .then((current) => {
        if (!stopped) {
          setListId(current);
        }
      })
      .catch((error: unknown) => log.warn("list not known", error));
    return () => {
      stopped = true;
    };
  }, [loaded, alone, tabId, windows]);

  return listId;
}

/** The library of a list, live. Change it with `messaging.sendMessage("library.run", command)`. */
export function useLibrary(listId: string | null): [library: Library, loaded: boolean] {
  const [library, , loaded] = useStorageItem(libraryItemOf(listId ?? MAIN_LIST));
  return [library, loaded && listId !== null];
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
