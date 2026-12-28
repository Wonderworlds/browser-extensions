import { mock } from "bun:test";
import { fakeBrowser } from "wxt/testing/fake-browser";
import type { PageAnalysis } from "../model";
import { messaging, type PageView } from "../protocol";
import { libraryItem, tabStates } from "../storage";
import { EMPTY_TAB, type TabState } from "../tab-state";
import { startBackground } from "./index";

/** Browser of the tests: tabs with (or without) a content script, permissions, side panel. */

type Listener = (...args: never[]) => unknown;

function makeEvent() {
  const listeners: Listener[] = [];
  return {
    addListener: (listener: Listener) => void listeners.push(listener),
    removeListener: () => {},
    emit: (...args: unknown[]) => {
      for (const listener of listeners) {
        listener(...(args as never[]));
      }
    },
  };
}

interface FakeTab {
  /** Other pages of the site, read without opening them. */
  pages?: Record<string, PageAnalysis>;
  id: number;
  windowId: number;
  url: string;
  title: string;
  /** What the content script answers; the page has none when `alive` is false. */
  analysis: PageAnalysis | null;
  alive: boolean;
  view: PageView | null;
  received: { type: string; data: unknown }[];
}

interface Message {
  type: string;
  data: unknown;
}

const ORIGINAL = { ...fakeBrowser } as Record<string, unknown>;
const pause = () => new Promise((resolve) => setTimeout(resolve, 0));
/** Lets everything started by an event end. */
export async function settled(): Promise<void> {
  for (let turn = 0; turn < 40; turn += 1) {
    await pause();
  }
}

export function createBrowser() {
  const tabs = new Map<number, FakeTab>();
  const allowed = new Set<string>();
  const registered: { id: string; matches: string[] }[] = [];
  const events = {
    clicked: makeEvent(),
    menu: makeEvent(),
    command: makeEvent(),
    added: makeEvent(),
    removed: makeEvent(),
    tabRemoved: makeEvent(),
    updated: makeEvent(),
    attached: makeEvent(),
    detached: makeEvent(),
    windowRemoved: makeEvent(),
  };
  const get = (id: number): FakeTab => {
    const tab = tabs.get(id);
    if (!tab) {
      throw new Error(`No tab ${id}`);
    }
    return tab;
  };
  let nextId = 100;

  const send = async (type: string, data: unknown, sender: object): Promise<unknown> => {
    const message = { id: 1, type, data, timestamp: Date.now() };
    const answer = await new Promise<{ res?: unknown; err?: { message: string } }>((resolve) => {
      void fakeBrowser.runtime.onMessage.trigger(message, sender as never, resolve as never);
    });
    if (answer.err) {
      throw new Error(answer.err.message);
    }
    return answer.res;
  };
  const id = fakeBrowser.runtime.id;
  const fromPage = (tabId: number, type: string, data?: unknown, over: object = {}) =>
    send(type, data, { id, frameId: 0, url: get(tabId).url, tab: { id: tabId }, ...over });
  /** A frame of the extension displayed in the tab. */
  const fromFrame = (tabId: number, type: string, data?: unknown) =>
    send(type, data, {
      id,
      frameId: 3,
      url: fakeBrowser.runtime.getURL("/toast.html"),
      tab: { id: tabId },
    });

  const addTab = (url: string, over: Partial<FakeTab> = {}): number => {
    nextId += 1;
    const tab = { windowId: 1, title: "Title", analysis: null, alive: false, view: null };
    tabs.set(nextId, { ...tab, id: nextId, url, received: [], ...over });
    return nextId;
  };
  const answer = (tab: FakeTab, { type, data }: Message): unknown => {
    tab.received.push({ type, data });
    if (type === "content.view") {
      tab.view = data as PageView;
    }
    if (type === "content.learn") {
      return tab.pages?.[(data as { url: string }).url] ?? null;
    }
    return type === "content.analyse" ? tab.analysis : undefined;
  };

  const openPanel = mock(async (_options: object) => {});
  const closePanel = mock(async (_options: object) => {});
  const setPanelBehavior = mock(async (_options: object) => {});
  /** Windows whose side panel is open. */
  const sidePanels = new Set<number>();
  const { local } = fakeBrowser.storage;
  /** Text on the icon, by tab. */
  const badges = new Map<number, string>();
  const createWindow = mock(async (_options: { url: string }) => ({}));

  Object.assign(fakeBrowser, {
    // The real one also accepts a callback, the only way to keep the user's gesture in Chrome.
    storage: {
      ...fakeBrowser.storage,
      local: {
        ...local,
        get: (keys: never, callback?: (items: object) => void) => {
          const items = local.get(keys);
          return callback ? void items.then(callback) : items;
        },
      },
    },
    runtime: Object.assign(Object.create(fakeBrowser.runtime), {
      getContexts: async () => [...sidePanels].map((windowId) => ({ windowId })),
    }),
    tabs: {
      onRemoved: events.tabRemoved,
      onUpdated: events.updated,
      onAttached: events.attached,
      onDetached: events.detached,
      get: async (tabId: number) => get(tabId),
      query: async ({ windowId }: { windowId?: number } = {}) =>
        [...tabs.values()].filter((tab) => windowId === undefined || tab.windowId === windowId),
      create: async ({ url, windowId = 1 }: { url: string; windowId?: number }) =>
        get(addTab(url, { windowId })),
      update: async (tabId: number, { url }: { url?: string }) => {
        const tab = get(tabId);
        if (url) {
          Object.assign(tab, { url, alive: false, view: null });
        }
        return tab;
      },
      sendMessage: (
        tabId: number,
        message: Message,
        options: { frameId?: number },
        callback: (answer?: unknown) => void,
      ) => {
        const tab = get(tabId);
        const { runtime } = fakeBrowser as unknown as {
          runtime: { lastError?: Error | undefined };
        };
        if (tab.alive && options.frameId === 0) {
          callback({ res: answer(tab, message) });
          return;
        }
        runtime.lastError = new Error("Receiving end does not exist");
        callback();
        runtime.lastError = undefined;
      },
    },
    scripting: {
      executeScript: async ({ target }: { target: { tabId: number } }) => {
        const tab = get(target.tabId);
        if (!tab.analysis) {
          throw new Error("Cannot access contents of the page");
        }
        tab.alive = true;
      },
      getRegisteredContentScripts: async () => registered,
      registerContentScripts: async (scripts: typeof registered) => {
        registered.push(...scripts);
      },
      updateContentScripts: async (scripts: typeof registered) => {
        registered.splice(0, registered.length, ...scripts);
      },
      unregisterContentScripts: async () => {
        registered.length = 0;
      },
    },
    permissions: {
      onAdded: events.added,
      onRemoved: events.removed,
      contains: async ({ origins }: { origins: string[] }) =>
        origins.every((origin) => allowed.has(origin)),
    },
    action: {
      onClicked: events.clicked,
      setTitle: async () => {},
      setBadgeBackgroundColor: async () => {},
      setBadgeText: async ({ tabId, text }: { tabId: number; text: string }) => {
        badges.set(tabId, text);
      },
    },
    commands: { onCommand: events.command },
    contextMenus: { onClicked: events.menu, removeAll: async () => {}, create: () => 1 },
    sidePanel: { open: openPanel, close: closePanel, setPanelBehavior },
    windows: {
      create: createWindow,
      update: async () => ({}),
      onRemoved: events.windowRemoved,
    },
  });
  startBackground();

  return {
    tabs,
    allowed,
    registered,
    events,
    get,
    addTab,
    fromPage,
    fromFrame,
    openPanel,
    closePanel,
    sidePanels,
    setPanelBehavior,
    createWindow,
    badges,
    state: async (tabId: number): Promise<TabState> =>
      (await tabStates.getValue())[String(tabId)] ?? EMPTY_TAB,
    library: () => libraryItem.getValue(),
    /** The page of the tab is loaded, on an allowed site, and announces itself. */
    async load(tabId: number, analysis: PageAnalysis) {
      Object.assign(get(tabId), { url: analysis.url, analysis, alive: true });
      return fromPage(tabId, "page.seen", analysis);
    },
  };
}

export function restoreBrowser(): void {
  messaging.removeAllListeners();
  Object.assign(fakeBrowser, ORIGINAL);
}
