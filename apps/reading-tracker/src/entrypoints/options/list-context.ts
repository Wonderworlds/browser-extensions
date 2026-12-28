import { useStorageItem } from "@repo/extension-kit/react";
import { createContext, useContext } from "react";
import { listName, listsItem, MAIN_LIST, type ReadingList } from "@/lib/lists";

/** Id of the list displayed by the page. */
export const ListContext = createContext<string>(MAIN_LIST);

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
