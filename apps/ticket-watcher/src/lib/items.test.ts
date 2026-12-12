import { expect, test } from "bun:test";
import {
  decideItems,
  describeItems,
  getPath,
  parseDate,
  passesFilters,
  rememberIds,
  selectItems,
} from "./items";
import { NO_FILTERS, type RequestSpec } from "./model";

/** Shape of a real slot list (anonymized). */
const slots = [
  {
    ids: "a,b",
    start: "2026-12-13T11:00:00.000+01:00",
    end: "2026-12-13T12:00:00.000+01:00",
    id: "s1",
    title: "Available",
  },
  {
    ids: "c,d",
    start: "2026-12-13T14:00:00.000+01:00",
    end: "2026-12-13T15:00:00.000+01:00",
    id: "s2",
    title: "Available",
  },
  {
    ids: "e,f",
    start: "2026-12-14T15:30:00.000+01:00",
    end: "2026-12-14T16:45:00.000+01:00",
    id: "s3",
    title: "Taken",
  },
];
const request: RequestSpec = {
  url: "https://projects.example.test/slots.json",
  rolling: [],
  listPath: "",
  idPath: "id",
  startPath: "start",
  endPath: "end",
  labelPath: "title",
};
const NOW = Date.parse("2026-12-12T10:00:00+01:00");

test("getPath walks objects and arrays", () => {
  expect(getPath({ data: { slots: [{ id: 7 }] } }, "data.slots.0.id")).toBe(7);
  expect(getPath({ a: 1 }, "")).toEqual({ a: 1 });
  expect(getPath({ a: 1 }, "a.b")).toBeUndefined();
});

test("parseDate accepts ISO strings and timestamps only", () => {
  expect(parseDate("2026-12-13T11:00:00.000+01:00")).toBe(Date.parse("2026-12-13T10:00:00Z"));
  expect(parseDate(1_797_000_000)).toBe(1_797_000_000_000);
  expect(parseDate("Available")).toBeNull();
});

test("an empty list means nothing is available", () => {
  const selection = selectItems([], request, { kind: "new-items" }, NO_FILTERS, NOW);
  expect(selection).toEqual({ list: [], total: 0 });
  expect(decideItems(selection ?? { list: [], total: 0 }, { kind: "new-items" }, [])).toMatchObject(
    {
      state: "unavailable",
      reason: "noItems",
    },
  );
});

test("a missing list is reported, not taken as empty", () => {
  expect(
    selectItems(
      { error: "login" },
      { ...request, listPath: "slots" },
      { kind: "non-empty" },
      NO_FILTERS,
      NOW,
    ),
  ).toBeNull();
});

test("new elements alert once; already reported ones do not", () => {
  const selection = selectItems(slots, request, { kind: "new-items" }, NO_FILTERS, NOW);
  if (!selection) {
    throw new Error("no selection");
  }
  const first = decideItems(selection, { kind: "new-items" }, []);
  expect(first).toMatchObject({ state: "available", reason: "newItems", count: 3 });
  const seen = rememberIds([], first.items);
  expect(decideItems(selection, { kind: "new-items" }, seen)).toMatchObject({
    state: "unavailable",
    reason: "noNewItems",
  });
  const more = {
    list: [...selection.list, { id: "s4", start: null, end: null, label: null }],
    total: 4,
  };
  expect(decideItems(more, { kind: "new-items" }, seen).items.map((item) => item.id)).toEqual([
    "s4",
  ]);
});

test("elements without an id field are identified by their content", () => {
  const selection = selectItems(
    slots,
    { ...request, idPath: null },
    { kind: "non-empty" },
    NO_FILTERS,
    NOW,
  );
  const again = selectItems(
    structuredClone(slots),
    { ...request, idPath: null },
    { kind: "non-empty" },
    NO_FILTERS,
    NOW,
  );
  expect(selection?.list.map((item) => item.id)).toEqual(again?.list.map((item) => item.id) ?? []);
  expect(new Set(selection?.list.map((item) => item.id)).size).toBe(3);
});

test("field equals keeps only matching elements", () => {
  const condition = { kind: "field-equals", path: "title", value: "available" } as const;
  const selection = selectItems(slots, request, condition, NO_FILTERS, NOW);
  expect(selection?.total).toBe(2);
});

test("count at least", () => {
  const selection = { list: [], total: 2 };
  expect(decideItems(selection, { kind: "count-at-least", min: 3 }, []).state).toBe("unavailable");
  expect(
    decideItems({ ...selection, total: 3 }, { kind: "count-at-least", min: 3 }, []).state,
  ).toBe("available");
});

test("filters: weekdays, hours, excluded dates, lead time", () => {
  const item = {
    id: "x",
    start: new Date(2026, 11, 13, 14, 0).toISOString(),
    end: null,
    label: null,
  };
  const now = new Date(2026, 11, 12, 10, 0).getTime();
  expect(passesFilters(item, NO_FILTERS, now)).toBe(true);
  expect(passesFilters(item, { ...NO_FILTERS, weekdays: [0] }, now)).toBe(true); // Sunday
  expect(passesFilters(item, { ...NO_FILTERS, weekdays: [1, 6] }, now)).toBe(false);
  expect(passesFilters(item, { ...NO_FILTERS, timeFrom: "09:00", timeTo: "12:00" }, now)).toBe(
    false,
  );
  expect(passesFilters(item, { ...NO_FILTERS, timeFrom: "13:30" }, now)).toBe(true);
  expect(
    passesFilters(
      item,
      { ...NO_FILTERS, excluded: [{ from: "2026-12-13", to: "2026-12-13" }] },
      now,
    ),
  ).toBe(false);
  expect(
    passesFilters(
      item,
      { ...NO_FILTERS, excluded: [{ from: "2026-12-20", to: "2026-12-24" }] },
      now,
    ),
  ).toBe(true);
  expect(passesFilters(item, { ...NO_FILTERS, minLeadMinutes: 60 * 24 }, now)).toBe(true);
  expect(passesFilters(item, { ...NO_FILTERS, minLeadMinutes: 60 * 30 }, now)).toBe(false);
  expect(passesFilters({ ...item, start: null }, { ...NO_FILTERS, weekdays: [1] }, now)).toBe(true);
});

test("describeItems lists dates, then labels, with a count of the rest", () => {
  const items = [
    {
      id: "1",
      start: new Date(2026, 11, 13, 11, 0).toISOString(),
      end: new Date(2026, 11, 13, 12, 0).toISOString(),
      label: null,
    },
    { id: "2", start: null, end: null, label: "Balcon" },
    { id: "3", start: null, end: null, label: "Fosse" },
  ];
  const text = describeItems(items, "fr-FR", 2);
  expect(text).toContain("11:00–12:00");
  expect(text).toContain("Balcon");
  expect(text.endsWith(" +1")).toBe(true);
});
