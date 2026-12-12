import { expect, test } from "bun:test";
import { applyPatch, parseNotificationId } from "./engine";
import type { Watcher } from "./model";

const watcher: Watcher = {
  id: "w1",
  url: "https://example.com/",
  title: "Show",
  tabId: 1,
  strategy: "auto",
  mode: "auto",
  intervalSec: 5,
  rule: null,
  status: "running",
  createdAt: 0,
};

test("applyPatch only changes the fields it sets", () => {
  expect(applyPatch(watcher, { intervalSec: 10 })).toEqual({ ...watcher, intervalSec: 10 });
  expect(applyPatch(watcher, { rule: { kind: "text-absent", pattern: "Complet" } }).rule).toEqual({
    kind: "text-absent",
    pattern: "Complet",
  });
  expect(applyPatch(watcher, {})).toEqual(watcher);
});

test.each([
  ["tw:available:w1", { kind: "available", watcherId: "w1" }],
  ["tw:blocked:w2", { kind: "blocked", watcherId: "w2" }],
  ["tw:test:test", null],
  ["other", null],
])("parseNotificationId(%p)", (id, expected) => {
  expect(parseNotificationId(id)).toEqual(expected);
});
