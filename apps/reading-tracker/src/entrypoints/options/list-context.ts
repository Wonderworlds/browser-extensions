import { useStorageItem } from "@repo/extension-kit/react";
import { createContext, useContext } from "react";
import { listName, listsItem, MAIN_LIST, type ReadingList } from "@/lib/lists";
import { EMPTY_LIBRARY, type Library, type Work } from "@/lib/model";

/** Id of the list displayed by the page. */
export const ListContext = createContext<string>(MAIN_LIST);

/** For the expanded work: its versions are in other tabs, which only hold the works of a type. */
export const VersionsContext = createContext<{
  /** The whole list. */
  library: Library;
  open: (work: Work) => void;
  /** Work opened from another one: it has to be brought into sight. */
  arrived: string | null;
}>({ library: EMPTY_LIBRARY, open: () => {}, arrived: null });

export interface OpenList {
  listId: string;
  /** Its name, only when there are several lists: alone, it needs none. */
  name: string | null;
  others: ReadingList[];
}

export function useOpenList(): OpenList {
  const listId = useContext(ListContext);
  const [lists] = useStorageItem(listsItem);
  const list = lists.find((item) => item.id === listId);
  return {
    listId,
    name: list && lists.length > 1 ? listName(list) : null,
    others: lists.filter((item) => item !== list),
  };
}
