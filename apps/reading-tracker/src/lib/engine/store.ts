import { applyCommand, type Command, type Undo } from "../commands";
import { EMPTY_LIBRARY, type Library, librarySchema } from "../model";
import { libraryItem, tabStates } from "../storage";
import { EMPTY_TAB, type TabState } from "../tab-state";
import { log } from "./log";
import {
  dismissedItem,
  lastSeparated,
  lastTokens,
  lastUndos,
  noZoneItem,
  separatedItem,
  startedItem,
  undoItem,
} from "./memory";
import { isJumpToken, type Memory, type Separated } from "./questions";
import { reconcileTab } from "./reconcile";

/**
 * Single writer of the library and of the tab states: every change is a transaction, and
 * transactions run one after the other. The queue is in memory, but it holds no state: each
 * transaction reads storage first.
 */

type Tabs = Record<string, TabState>;

export interface Changes {
  library: { before: Library; after: Library } | null;
  /** Tabs whose state changed; `null` when it was deleted. */
  tabs: { tabId: number; before: TabState; after: TabState | null }[];
}

export interface Transaction {
  readonly now: number;
  library(): Promise<Library>;
  /** Applies commands. `after === before` when they change nothing. */
  run(commands: readonly Command[]): Promise<{ before: Library; after: Library }>;
  setLibrary(library: Library): Promise<void>;
  /** Keeps what is needed to undo a change; null when it cannot be stored. */
  saveUndo(undo: Undo): Promise<string | null>;
  takeUndo(id: string): Promise<Undo | null>;
  tabs(): Promise<Readonly<Tabs>>;
  tab(tabId: number): Promise<TabState>;
  setTab(tabId: number, state: TabState): Promise<void>;
  removeTab(tabId: number): Promise<void>;
  memory(tabId: number): Promise<Memory>;
  dismiss(tabId: number, token: string): Promise<void>;
  /** Asks again the questions about chapters: another one is opened. */
  askJumpsAgain(tabId: number): Promise<void>;
  separate(pairs: readonly Separated[]): Promise<void>;
}

/** Never replaces an unreadable library by an empty one: the user's data would be lost. */
async function readLibrary(): Promise<Library> {
  const result = librarySchema.safeParse((await libraryItem.raw.getValue()) ?? EMPTY_LIBRARY);
  if (!result.success) {
    throw new Error("The stored library is not valid", { cause: result.error });
  }
  return result.data;
}

/** The states of the previous browser session are dropped: their tab ids mean nothing. */
async function readTabs(): Promise<Tabs> {
  if (await startedItem.getValue()) {
    return tabStates.getValue();
  }
  await tabStates.setValue({});
  await startedItem.setValue(true);
  return {};
}

const isSame = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

function createTransaction() {
  const now = Date.now();
  let library: { before: Library; after: Library } | null = null;
  let tabs: { before: Tabs; after: Tabs } | null = null;

  const readLibraryOnce = async () => {
    if (!library) {
      const stored = await readLibrary();
      library = { before: stored, after: stored };
    }
    return library;
  };
  const readTabsOnce = async () => {
    if (!tabs) {
      const stored = await readTabs();
      tabs = { before: stored, after: stored };
    }
    return tabs;
  };

  const transaction: Transaction = {
    now,
    library: async () => (await readLibraryOnce()).after,
    async run(commands) {
      const state = await readLibraryOnce();
      const before = state.after;
      state.after = commands.reduce((next, command) => applyCommand(next, command, now), before);
      return { before, after: state.after };
    },
    async setLibrary(next) {
      (await readLibraryOnce()).after = next;
    },
    async saveUndo(undo) {
      const id = crypto.randomUUID();
      try {
        await undoItem.setValue(lastUndos([...(await undoItem.getValue()), { id, undo }]));
        return id;
      } catch (error) {
        log.warn("undo not stored", error);
        return null;
      }
    },
    async takeUndo(id) {
      const undos = await undoItem.getValue();
      const found = undos.find((item) => item.id === id);
      if (found) {
        await undoItem.setValue(undos.filter((item) => item !== found));
      }
      return found?.undo ?? null;
    },
    tabs: async () => (await readTabsOnce()).after,
    tab: async (tabId) => (await readTabsOnce()).after[String(tabId)] ?? EMPTY_TAB,
    async setTab(tabId, state) {
      const all = await readTabsOnce();
      all.after = { ...all.after, [String(tabId)]: state };
    },
    async removeTab(tabId) {
      const all = await readTabsOnce();
      const { [String(tabId)]: _removed, ...rest } = all.after;
      all.after = rest;
      const { [String(tabId)]: tokens, ...others } = await dismissedItem.getValue();
      if (tokens) {
        await dismissedItem.setValue(others);
      }
    },
    memory: async (tabId) => ({
      dismissed: (await dismissedItem.getValue())[String(tabId)] ?? [],
      noZone: await noZoneItem.getValue(),
      separated: await separatedItem.getValue(),
    }),
    async dismiss(tabId, token) {
      const all = await dismissedItem.getValue();
      const own = all[String(tabId)] ?? [];
      if (!own.includes(token)) {
        await dismissedItem.setValue({ ...all, [String(tabId)]: lastTokens([...own, token]) });
      }
    },
    async askJumpsAgain(tabId) {
      const all = await dismissedItem.getValue();
      const own = all[String(tabId)] ?? [];
      const kept = own.filter((token) => !isJumpToken(token));
      if (kept.length < own.length) {
        await dismissedItem.setValue({ ...all, [String(tabId)]: kept });
      }
    },
    async separate(pairs) {
      const known = await separatedItem.getValue();
      const added = pairs.filter((pair) => !known.some((item) => isSame(item, pair)));
      if (added.length > 0) {
        await separatedItem.setValue(lastSeparated([...known, ...added]));
      }
    },
  };

  const commit = async (): Promise<Changes> => {
    const changes: Changes = { library: null, tabs: [] };
    if (library && library.after !== library.before) {
      await libraryItem.setValue(library.after);
      changes.library = library;
      const all = await readTabsOnce();
      const { after } = library;
      all.after = Object.fromEntries(
        Object.entries(all.after).map(([tabId, state]) => [tabId, reconcileTab(state, after)]),
      );
    }
    if (!tabs) {
      return changes;
    }
    const { before, after } = tabs;
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (!isSame(before[key], after[key])) {
        changes.tabs.push({
          tabId: Number(key),
          before: before[key] ?? EMPTY_TAB,
          after: after[key] ?? null,
        });
      }
    }
    if (changes.tabs.length > 0) {
      await tabStates.setValue(after);
      await rememberNoZone(changes);
    }
    return changes;
  };

  return { transaction, commit };
}

/** Once displayed, "reading area not found" is not shown again for the site. */
async function rememberNoZone({ tabs }: Changes): Promise<void> {
  const shown = tabs.flatMap(({ after }) =>
    after?.toast?.kind === "noZone" ? [after.toast.siteId] : [],
  );
  const known = await noZoneItem.getValue();
  const added = shown.filter((siteId) => !known.includes(siteId));
  if (added.length > 0) {
    await noZoneItem.setValue([...known, ...added]);
  }
}

let queue: Promise<unknown> = Promise.resolve();
let onCommit: (changes: Changes) => void = () => {};

/** Called after each transaction, outside the queue. */
export function setCommitListener(listener: (changes: Changes) => void): void {
  onCommit = listener;
}

/** Nothing is written when `work` throws. Never start a transaction inside another one. */
export function transact<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
  const result = queue.then(async () => {
    const { transaction, commit } = createTransaction();
    const value = await work(transaction);
    onCommit(await commit());
    return value;
  });
  queue = result.catch(() => undefined);
  return result;
}
