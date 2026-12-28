import { browser } from "wxt/browser";
import { undoOf } from "../commands";
import {
  isNameTaken,
  libraryItemOf,
  listsItem,
  MAIN_LIST,
  MAX_LISTS,
  type ReadingList,
  windowListsItem,
} from "../lists";
import { moveWorks } from "../move";
import { markTabs } from "./badge";
import { flushPositions } from "./reading";
import { syncSites } from "./sites";
import { type Transaction, transact } from "./store";
import { pushView } from "./view";
import { refreshPage, stopChapterTimer } from "./visits";

/** Reading lists: created, renamed, removed, chosen by window, and works moved between them. */

const tabsOfWindow = async (windowId: number): Promise<number[]> =>
  (await browser.tabs.query({ windowId })).flatMap(({ id }) => id ?? []);

/** Forgets what the tabs showed: it was about another list. */
async function resetTabs(transaction: Transaction, tabIds: readonly number[]): Promise<void> {
  const states = await transaction.tabs();
  for (const tabId of tabIds) {
    stopChapterTimer(tabId);
    if (states[String(tabId)]) {
      await transaction.resetTab(tabId);
    }
  }
}

/** Their pages are read again, for the list that the window now shows. */
async function readAgain(tabIds: readonly number[]): Promise<void> {
  await markTabs(tabIds);
  await Promise.all(
    tabIds.map(async (tabId) => {
      const state = await transact(tabId, (transaction) => transaction.tab(tabId));
      if (await pushView(tabId, state)) {
        await refreshPage(tabId);
      }
    }),
  );
}

export const currentList = (tabId: number | null): Promise<string> =>
  transact(tabId, (transaction) => transaction.listId());

/** Shows a list in the window of the tab. The other windows keep theirs. */
export async function chooseList(tabId: number, listId: string): Promise<void> {
  await flushPositions();
  const tabIds = await transact({ listId }, async (transaction) => {
    await transaction.listId(); // It must exist.
    if ((await transaction.listOf(tabId)) === listId) {
      return [];
    }
    const { windowId } = await browser.tabs.get(tabId);
    const { windows, moves } = await windowListsItem.getValue();
    const { [String(windowId)]: _previous, ...others } = windows;
    await windowListsItem.setValue({
      windows: listId === MAIN_LIST ? others : { ...others, [String(windowId)]: listId },
      moves,
    });
    const found = await tabsOfWindow(windowId);
    await resetTabs(transaction, found);
    return found;
  });
  await readAgain(tabIds);
}

function checkName(lists: readonly ReadingList[], name: string, exceptId?: string): void {
  if (isNameTaken(lists, name, exceptId)) {
    throw new Error("Another list has this name");
  }
}

export function createList(name: string): Promise<{ listId: string }> {
  return transact(null, async (transaction) => {
    const lists = await transaction.lists();
    checkName(lists, name);
    if (lists.length >= MAX_LISTS) {
      throw new Error("Too many lists");
    }
    const id = crypto.randomUUID();
    await listsItem.setValue([...lists, { id, name }]);
    return { listId: id };
  });
}

export function renameList(listId: string, name: string): Promise<void> {
  return transact({ listId }, async (transaction) => {
    await transaction.listId();
    const lists = await transaction.lists();
    checkName(lists, name, listId);
    await listsItem.setValue(lists.map((list) => (list.id === listId ? { ...list, name } : list)));
  });
}

/** For good, with its works. The windows that showed it go back to the default list. */
export async function removeList(listId: string): Promise<void> {
  if (listId === MAIN_LIST) {
    throw new Error("The default list cannot be removed");
  }
  const tabIds = await transact({ listId }, async (transaction) => {
    await transaction.listId();
    const { windows, moves } = await windowListsItem.getValue();
    const showing = Object.keys(windows).filter((windowId) => windows[windowId] === listId);
    const found = (await Promise.all(showing.map((id) => tabsOfWindow(Number(id))))).flat();
    const lists = await transaction.lists();
    await listsItem.setValue(lists.filter((list) => list.id !== listId));
    await windowListsItem.setValue({
      windows: Object.fromEntries(Object.entries(windows).filter(([, id]) => id !== listId)),
      moves,
    });
    await libraryItemOf(listId).removeValue();
    await resetTabs(transaction, found);
    return found;
  });
  await syncSites();
  await readAgain(tabIds);
}

/** Progress, tags, ratings and comments follow the works. */
export async function moveToList(
  from: string,
  to: string,
  workIds: readonly string[],
): Promise<{ undo: string | null }> {
  await flushPositions();
  return transact({ listId: from }, async (transaction) => {
    await transaction.listId();
    const lists = await transaction.lists();
    if (from === to || !lists.some((list) => list.id === to)) {
      throw new Error("Unknown list");
    }
    const source = await transaction.library(from);
    const target = await transaction.library(to);
    const moved = moveWorks(source, target, workIds, transaction.now);
    if (!moved) {
      return { undo: null };
    }
    await transaction.setLibrary(moved.from, from);
    await transaction.setLibrary(moved.to, to);
    const undo = await transaction.saveUndos([
      { listId: from, undo: undoOf(source, moved.from) },
      { listId: to, undo: undoOf(target, moved.to) },
    ]);
    return { undo };
  });
}

/**
 * List that each tab showed when it left its window. Lost when the background stops meanwhile: the
 * tab is then read again, whatever its list.
 */
const detached = new Map<number, Promise<string>>();

/** Synchronous: "attached" may follow at once. */
export function onTabDetached(tabId: number, windowId: number): void {
  const list = windowListsItem
    .getValue()
    .then(({ windows }) => windows[String(windowId)] ?? MAIN_LIST);
  detached.set(tabId, list);
}

/** A tab follows the list of its new window. */
export async function onTabAttached(tabId: number): Promise<void> {
  const left = detached.get(tabId);
  detached.delete(tabId);
  const before = await left;
  await flushPositions();
  const changed = await transact(null, async (transaction) => {
    const alone = (await transaction.lists()).length === 1;
    if (alone || (await transaction.listOf(tabId)) === before) {
      return false;
    }
    const { windows, moves } = await windowListsItem.getValue();
    await windowListsItem.setValue({ windows, moves: moves + 1 });
    await resetTabs(transaction, [tabId]);
    return true;
  });
  if (changed) {
    await readAgain([tabId]);
  }
}

export function onWindowRemoved(windowId: number): Promise<void> {
  return transact(null, async () => {
    const { windows, moves } = await windowListsItem.getValue();
    const { [String(windowId)]: closed, ...others } = windows;
    if (closed !== undefined) {
      await windowListsItem.setValue({ windows: others, moves });
    }
  });
}
