import { expect, test } from "bun:test";
import type { Watcher, WatchSpec } from "./model";
import { chooseEasy, draftToPatch, draftToSpec, easyChoice, toDraft } from "./watcher-draft";

const watcher: Watcher = {
  id: "w1",
  url: "https://projects.example.test/slots",
  title: " Concert ",
  tabId: 1,
  strategy: "auto",
  mode: "auto",
  intervalSec: 5,
  spec: { source: "site" },
  editorMode: "easy",
  status: "running",
  createdAt: 0,
};
const draft = toDraft(watcher);

test("a valid draft becomes a trimmed patch", () => {
  expect(draftToPatch(draft)).toEqual({
    title: "Concert",
    strategy: "auto",
    mode: "auto",
    intervalSec: 5,
    spec: { source: "site" },
    editorMode: "easy",
  });
});

test("easy choices are plain text conditions", () => {
  const next = chooseEasy(
    { ...draft, page: { ...draft.page, text: "Available", regex: true } },
    "text-appears",
  );
  expect(easyChoice(next)).toBe("text-appears");
  expect(draftToSpec(next)).toEqual({
    source: "page",
    condition: { kind: "text-appears", text: "Available", regex: false },
  });
});

test("a count condition carries its number", () => {
  const next = chooseEasy(
    { ...draft, page: { ...draft.page, text: "places", min: "2" } },
    "count-at-least",
  );
  expect(draftToSpec(next)).toEqual({
    source: "page",
    condition: { kind: "count-at-least", text: "places", count: "number", min: 2 },
  });
});

test("expert-only settings are not shown as an easy choice", () => {
  expect(easyChoice({ ...draft, source: "request" })).toBeNull();
  expect(
    easyChoice({ ...draft, source: "page", page: { ...draft.page, kind: "selector-absent" } }),
  ).toBeNull();
});

test("a request draft round-trips through the spec", () => {
  const spec: WatchSpec = {
    source: "request",
    request: {
      url: "https://projects.example.test/slots.json?start=2026-12-07",
      rolling: [{ param: "start", offsetDays: 0 }],
      listPath: "",
      idPath: "id",
      startPath: "start",
      endPath: "end",
      labelPath: null,
    },
    condition: { kind: "new-items" },
    filters: { weekdays: [6], timeFrom: "09:00", timeTo: null, excluded: [], minLeadMinutes: 60 },
  };
  const loaded = toDraft({ ...watcher, spec, editorMode: "expert" });
  expect(draftToSpec(loaded)).toEqual(spec);
});

test.each([
  { interval: "2" },
  { interval: "abc" },
  { source: "page" as const },
  { source: "request" as const },
])("invalid draft %p is refused", (change) => {
  expect(draftToPatch({ ...draft, ...change })).toBeNull();
});
