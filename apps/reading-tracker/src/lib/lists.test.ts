import { expect, test } from "bun:test";
import {
  isNameTaken,
  libraryItemOf,
  listName,
  listsItem,
  MAIN_LIST,
  sitesOfAllLists,
} from "./lists";
import { EMPTY_LIBRARY } from "./model";
import { libraryItem } from "./storage";
import { makeSite } from "./test-utils";

const lists = [
  { id: MAIN_LIST, name: null },
  { id: "evening", name: "Soirée" },
];

test("the default list has a name until it is renamed", () => {
  expect(listName({ name: null })).toBe("Ma lecture");
  expect(listName({ name: "Manga" })).toBe("Manga");
});

test("two lists cannot have the same name, whatever the case", () => {
  expect(isNameTaken(lists, " soirée ")).toBe(true);
  expect(isNameTaken(lists, "ma lecture")).toBe(true);
  expect(isNameTaken(lists, "SOIRÉE", "evening")).toBe(false);
  expect(isNameTaken(lists, "Manga")).toBe(false);
});

test("the default list is the library that already exists; the others are apart", async () => {
  expect(libraryItemOf(MAIN_LIST)).toBe(libraryItem);
  expect(libraryItemOf("evening")).toBe(libraryItemOf("evening"));
  await listsItem.setValue(lists);
  const other = makeSite({ id: "b" });
  await libraryItem.setValue({ ...EMPTY_LIBRARY, sites: [makeSite()] });
  await libraryItemOf("evening").setValue({ ...EMPTY_LIBRARY, sites: [other] });
  expect((await libraryItem.getValue()).sites).toEqual([makeSite()]);
  expect(await sitesOfAllLists()).toEqual([makeSite(), other]);
});
