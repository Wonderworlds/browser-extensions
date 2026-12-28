import { describe, expect, test } from "bun:test";
import { applyCommand } from "@/lib/commands";
import { EMPTY_LIBRARY, type Library } from "@/lib/model";
import { makeAnalysis, makeSite, makeWork } from "@/lib/test-utils";
import {
  commandsToAdd,
  commandsToEdit,
  EMPTY_FORM,
  formOfPage,
  formOfWork,
  NEW_SAGA,
  NO_TYPE,
  parseNumber,
  workFormSchema,
} from "./work-form";

const library: Library = { ...EMPTY_LIBRARY, sites: [makeSite()] };
const errorsOf = (over: Partial<typeof EMPTY_FORM>) =>
  workFormSchema
    .safeParse({ ...EMPTY_FORM, title: "A", ...over })
    .error?.issues.map((issue) => issue.path[0]);

test("parses chapter numbers", () => {
  expect(["10,5", " 7 ", "", "-1", "1e3", "abc"].map(parseNumber)).toEqual([
    10.5,
    7,
    null,
    null,
    null,
    null,
  ]);
});

test("validates the form", () => {
  expect(errorsOf({})).toBeUndefined();
  expect(errorsOf({ title: "  " })).toEqual(["title"]);
  expect(errorsOf({ cover: "javascript:alert(1)" })).toEqual(["cover"]);
  expect(errorsOf({ chapter: "12", total: "10" })).toEqual(["total"]);
  expect(errorsOf({ saga: NEW_SAGA })).toEqual(["sagaTitle"]);
});

describe("adding", () => {
  test("the chapter displayed is being read, not read yet", () => {
    expect(formOfPage(makeAnalysis({ chapter: 12, total: 140 }))).toMatchObject({
      chapter: "11",
      total: "140",
      state: "reading",
    });
    expect(formOfPage(makeAnalysis({ kind: "work", chapter: null })).state).toBe("todo");
    expect(formOfPage(makeAnalysis({ kind: "other" }))).toEqual(EMPTY_FORM);
  });

  test("links the page of a followed site, and keeps its other titles", () => {
    const page = makeAnalysis({ title: "Iron Mist", altTitles: ["Brume de fer", "鉄の霧"] });
    const form = { ...EMPTY_FORM, title: "Brume de fer", chapter: "7" };
    const { id, commands } = commandsToAdd(form, library, page, "site");
    const next = commands.reduce((state, command) => applyCommand(state, command, 9), library);
    expect(next.works[id]).toMatchObject({
      title: "Brume de fer",
      altTitles: ["Iron Mist", "鉄の霧"],
      readThrough: 7,
      sources: [{ siteId: "site", key: "/w", url: "https://a.test/w", offset: 0 }],
    });
  });

  test("works by hand, without a page or on a site that is not followed", () => {
    const form = { ...EMPTY_FORM, title: "Paper book" };
    for (const page of [null, makeAnalysis()]) {
      const [command] = commandsToAdd(form, library, page, null).commands;
      expect(command).toMatchObject({ works: [{ title: "Paper book", sources: [] }] });
    }
  });
});

test("creates a new saga once", () => {
  const work = makeWork();
  const form = { ...formOfWork(work), saga: NEW_SAGA, sagaTitle: "Cycle des Marées", volume: "2" };
  expect(commandsToEdit(form, work, library, () => "tides")).toMatchObject([
    { type: "addSaga", id: "tides", title: "Cycle des Marées" },
    { type: "editWork", patch: { saga: { id: "tides", volume: 2 } } },
  ]);
  const known = { ...library, sagas: [{ id: "old", title: "cycle des marees" }] };
  expect(commandsToEdit(form, work, known)).toMatchObject([
    { type: "editWork", patch: { saga: { id: "old", volume: 2 } } },
  ]);
});

test("authors: untouched, typed or emptied", () => {
  const work = makeWork();
  const patchOf = (authors: string[] | null) => {
    const [command] = commandsToEdit({ ...formOfWork(work), authors }, work, library);
    return command?.type === "editWork" ? command.patch.authors : null;
  };
  expect(formOfWork(work).authors).toBeNull();
  expect(patchOf(null)).toBeUndefined();
  expect(patchOf(["Mara Voss"])).toEqual(["Mara Voss"]);
  expect(patchOf([])).toEqual([]);
  expect(formOfPage(makeAnalysis({ authors: ["Mara Voss"] })).authors).toEqual(["Mara Voss"]);
});

test("a work of a page has the type of its site, unless none is chosen", () => {
  const form = formOfPage(makeAnalysis(), "novel");
  const typeOf = (type: string) => {
    const [add] = commandsToAdd({ ...form, type }, library, makeAnalysis(), "site").commands;
    return add?.type === "addWorks" ? add.works[0]?.typeId : undefined;
  };
  expect(form.type).toBe("novel");
  expect(typeOf(form.type)).toBe("novel");
  expect(typeOf(NO_TYPE)).toBeNull();
});
