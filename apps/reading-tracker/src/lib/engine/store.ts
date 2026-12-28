import { browser } from "wxt/browser";
import { applyCommand, applyUndo, type Command, type Undo } from "../commands";
import {
  libraryItemOf,
  listsItem,
  listsSchema,
  MAIN_LIST,
  type ReadingList,
  windowListsItem,
} from "../lists";
import { EMPTY_LIBRARY, type Library, librarySchema } from "../model";
import { tabStates } from "../storage";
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
  libraries: { listId: string; before: Library; after: Library }[];
  /** Tabs whose state changed; `null` when it was deleted. */
  tabs: { tabId: number; before: TabState; after: TabState | null }[];
}

/**
 * Whose list a transaction works on: the one of the window of a tab, the default one (null), or a
 * given one.
 */
export type Scope = number | null | { listId: string };

export interface ListUndo {
  listId: string;
  undo: Undo;
}

export interface Transaction {
  readonly now: number;
  lists(): Promise<ReadingList[]>;
  /** The list of the transaction. Throws when its tab or the list no longer exists. */
  listId(): Promise<string>;
  /** List shown by the window of a tab; null when the tab is closed. */
  listOf(tabId: number): Promise<string | null>;
  /** Without `listId`, the library of the transaction's list. */
  library(listId?: string): Promise<Library>;
  /** Applies commands. `after === before` when they change nothing. */
  run(commands: readonly Command[]): Promise<{ before: Library; after: Library }>;
  setLibrary(library: Library, listId?: string): Promise<void>;
  /** Keeps what is needed to undo a change; null when it cannot be stored. */
  saveUndo(undo: Undo): Promise<string | null>;
  saveUndos(changes: ListUndo[]): Promise<string | null>;
  /** Undoes a change in the lists that it touched. false when it is too late. */
  undo(id: string): Promise<boolean>;
  tabs(): Promise<Readonly<Tabs>>;
  tab(tabId: number): Promise<TabState>;
  setTab(tabId: number, state: TabState): Promise<void>;
  removeTab(tabId: number): Promise<void>;
  /** The tab shows another list: nothing of the previous one is kept, not even the way back. */
  resetTab(tabId: number): Promise<void>;
  memory(tabId: number): Promise<Memory>;
  dismiss(tabId: number, token: string): Promise<void>;
  /** Asks again the questions about chapters: another one is opened. */
  askJumpsAgain(tabId: number): Promise<void>;
  separate(pairs: readonly Separated[]): Promise<void>;
}

/** Never replaces an unreadable library by an empty one: the user's data would be lost. */
async function readLibrary(listId: string): Promise<Library> {
  const stored = await libraryItemOf(listId).raw.getValue();
  const result = librarySchema.safeParse(stored ?? EMPTY_LIBRARY);
  if (!result.success) {
    throw new Error("The stored library is not valid", { cause: result.error });
  }
  return result.data;
}

/** Same: a list missing from the index could not be opened any more. */
async function readLists(): Promise<ReadingList[]> {
  const result = listsSchema.safeParse((await listsItem.raw.getValue()) ?? listsItem.fallback);
  if (!result.success) {
    throw new Error("The stored lists are not valid", { cause: result.error });
  }
  return result.data;
}

/** What is known by tab or window id means nothing after the browser is restarted. */
async function forgetLastSession(): Promise<void> {
  if (!(await startedItem.getValue())) {
    await tabStates.setValue({});
    await windowListsItem.removeValue();
    await startedItem.setValue(true);
  }
}

const isKnown = (lists: readonly ReadingList[], listId: string) =>
  lists.some((list) => list.id === listId);

/** null when the tab is closed. */
async function findListOf(tabId: number, lists: readonly ReadingList[]): Promise<string | null> {
  if (lists.length === 1) {
    return MAIN_LIST;
  }
  const tab = await browser.tabs.get(tabId).catch(() => null);
  if (!tab) {
    return null;
  }
  const listId = (await windowListsItem.getValue()).windows[String(tab.windowId)];
  return listId !== undefined && isKnown(lists, listId) ? listId : MAIN_LIST;
}

async function resolveScope(scope: Scope, lists: readonly ReadingList[]): Promise<string> {
  if (scope === null) {
    return MAIN_LIST;
  }
  const listId = typeof scope === "number" ? await findListOf(scope, lists) : scope.listId;
  // Never another list instead: what was read in a list would appear in another one.
  if (listId === null || !isKnown(lists, listId)) {
    throw new Error("The list is not open any more");
  }
  return listId;
}

const isSame = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** States of the tabs, aligned with the changes of the lists that they show. */
async function alignTabs(tabs: Tabs, changes: Changes["libraries"]): Promise<Tabs> {
  const lists = await readLists();
  const aligned = await Promise.all(
    Object.entries(tabs).map(async ([tabId, state]) => {
      const listId = await findListOf(Number(tabId), lists);
      const change = changes.find((item) => item.listId === listId);
      return [tabId, change ? reconcileTab(state, change.after) : state] as const;
    }),
  );
  return Object.fromEntries(aligned);
}

const countWorks = ({ works }: Library) => Object.keys(works).length;
type Change = Pick<Changes["libraries"][number], "before" | "after">;
const gain = ({ before, after }: Change) => countWorks(after) - countWorks(before);
const gainsFirst = (a: Change, b: Change) => gain(b) - gain(a);

function createTransaction(scope: Scope) {
  const now = Date.now();
  const libraries = new Map<string, { before: Library; after: Library }>();
  let own: string | null = null;
  let tabs: { before: Tabs; after: Tabs } | null = null;

  const ownList = async (): Promise<string> => {
    own ??= await resolveScope(scope, await readLists());
    return own;
  };
  const readLibraryOnce = async (given?: string) => {
    const listId = given ?? (await ownList());
    let library = libraries.get(listId);
    if (!library) {
      const stored = await readLibrary(listId);
      library = { before: stored, after: stored };
      libraries.set(listId, library);
    }
    return library;
  };
  const readTabsOnce = async () => {
    if (!tabs) {
      const stored = await tabStates.getValue();
      tabs = { before: stored, after: stored };
    }
    return tabs;
  };

  const transaction: Transaction = {
    now,
    lists: readLists,
    listId: ownList,
    listOf: async (tabId) => findListOf(tabId, await readLists()),
    library: async (listId) => (await readLibraryOnce(listId)).after,
    async run(commands) {
      const state = await readLibraryOnce();
      const before = state.after;
      state.after = commands.reduce((next, command) => applyCommand(next, command, now), before);
      return { before, after: state.after };
    },
    async setLibrary(next, listId) {
      (await readLibraryOnce(listId)).after = next;
    },
    saveUndo: async (undo) => transaction.saveUndos([{ listId: await ownList(), undo }]),
    async saveUndos(changes) {
      const id = crypto.randomUUID();
      try {
        await undoItem.setValue(lastUndos([...(await undoItem.getValue()), { id, changes }]));
        return id;
      } catch (error) {
        log.warn("undo not stored", error);
        return null;
      }
    },
    async undo(id) {
      const undos = await undoItem.getValue();
      const found = undos.find((item) => item.id === id);
      const lists = await readLists();
      if (!found?.changes.every(({ listId }) => isKnown(lists, listId))) {
        return false;
      }
      await undoItem.setValue(undos.filter((item) => item !== found));
      for (const { listId, undo } of found.changes) {
        const library = await readLibraryOnce(listId);
        library.after = applyUndo(library.after, undo);
      }
      return true;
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
    async resetTab(tabId) {
      const { panelOpen } = await transaction.tab(tabId);
      await transaction.setTab(tabId, { ...EMPTY_TAB, panelOpen });
      const { [String(tabId)]: _tokens, ...others } = await dismissedItem.getValue();
      await dismissedItem.setValue(others);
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
    const libraryChanges = [...libraries].flatMap(([listId, { before, after }]) =>
      after === before ? [] : [{ listId, before, after }],
    );
    const changes: Changes = { libraries: libraryChanges, tabs: [] };
    // Stopped between two lists, a move leaves its works in both of them rather than in none.
    for (const { listId, after } of libraryChanges.toSorted(gainsFirst)) {
      await libraryItemOf(listId).setValue(after);
    }
    if (libraryChanges.length > 0) {
      const all = await readTabsOnce();
      all.after = await alignTabs(all.after, libraryChanges);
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
export function transact<T>(
  scope: Scope,
  work: (transaction: Transaction) => Promise<T>,
): Promise<T> {
  const result = queue.then(async () => {
    await forgetLastSession();
    const { transaction, commit } = createTransaction(scope);
    const value = await work(transaction);
    onCommit(await commit());
    return value;
  });
  queue = result.catch(() => undefined);
  return result;
}
