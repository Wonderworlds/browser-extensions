import { defineValidatedItem, type ValidatedStorageItem } from "@repo/extension-kit/storage";
import { z } from "@/lib/zod";
import { t } from "./i18n";
import type { Library, Site } from "./model";
import { passwordDigestSchema } from "./password";
import { defineLibraryItem, libraryItem } from "./storage";

/**
 * Reading lists. Each one is a whole library (works, tags, sagas, sites, ignored works), stored on
 * its own: nothing of a list is known by another one. A window shows one list, the default one
 * until the user chooses another.
 */

/** The default list: the library that exists since the first version. Never removed. */
export const MAIN_LIST = "main";
export const MAX_LISTS = 50;

export const listNameSchema = z.string().trim().min(1).max(60);
export const readingListSchema = z.object({
  id: z.string().min(1).max(100),
  /** null: never renamed (default list only). */
  name: listNameSchema.nullable(),
  /** Asked in each window that opens the list. Never on the default list. */
  password: passwordDigestSchema.optional(),
});
export type ReadingList = z.infer<typeof readingListSchema>;

export const listsSchema = z
  .array(readingListSchema)
  .max(MAX_LISTS)
  .refine((lists) => lists[0]?.id === MAIN_LIST, "The default list comes first")
  .refine((lists) => !lists[0]?.password, "The default list has no password");

/** READ ONLY outside the background. The default list is always the first one. */
export const listsItem = defineValidatedItem("local:lists", {
  schema: listsSchema,
  fallback: [{ id: MAIN_LIST, name: null }],
  version: 1,
});

/**
 * READ ONLY outside the background. List of each window (by window id) that does not show the
 * default one. `local`: the frames of Firefox cannot read `session`. Emptied when the browser
 * starts.
 */
export const windowListsItem = defineValidatedItem("local:windowLists", {
  schema: z.object({
    windows: z.record(z.string(), z.string()),
    /** Changes when a tab goes to another window: its pages ask again for their list. */
    moves: z.number().int(),
  }),
  fallback: { windows: {}, moves: 0 },
});

const items = new Map<string, ValidatedStorageItem<Library>>([[MAIN_LIST, libraryItem]]);

/** Library of a list. READ ONLY outside the background. */
export function libraryItemOf(listId: string): ValidatedStorageItem<Library> {
  let item = items.get(listId);
  if (!item) {
    item = defineLibraryItem(`local:library:${listId}`);
    items.set(listId, item);
  }
  return item;
}

export const isProtected = ({ password }: Pick<ReadingList, "password">): boolean =>
  password !== undefined;

export const listName = ({ name }: Pick<ReadingList, "name">): string => name ?? t("panelTitle");

/** The name, as compared with the others: two lists cannot be told apart by their case. */
const nameKey = (name: string) => name.trim().toLocaleLowerCase();

export const isNameTaken = (
  lists: readonly ReadingList[],
  name: string,
  exceptId?: string,
): boolean =>
  lists.some((list) => list.id !== exceptId && nameKey(listName(list)) === nameKey(name));

/** Sites followed by any list: the permission of a site is shared, unlike everything else. */
export async function sitesOfAllLists(): Promise<Site[]> {
  const lists = await listsItem.getValue();
  const libraries = await Promise.all(lists.map(({ id }) => libraryItemOf(id).getValue()));
  return libraries.flatMap((library) => library.sites);
}
