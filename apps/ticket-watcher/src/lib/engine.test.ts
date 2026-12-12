import { expect, test } from "bun:test";
import { applyPatch, mergeCandidates, parseNotificationId } from "./engine";
import type { Watcher } from "./model";

const watcher: Watcher = {
  id: "w1",
  url: "https://example.com/",
  title: "Show",
  tabId: 1,
  strategy: "auto",
  mode: "auto",
  intervalSec: 5,
  spec: { source: "site" },
  editorMode: "easy",
  status: "running",
  createdAt: 0,
};

test("applyPatch only changes the fields it sets", () => {
  expect(applyPatch(watcher, { intervalSec: 10 })).toEqual({ ...watcher, intervalSec: 10 });
  const spec = {
    source: "page",
    condition: { kind: "text-disappears", text: "Complet", regex: false },
  } as const;
  expect(applyPatch(watcher, { spec }).spec).toEqual(spec);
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

test("mergeCandidates puts the newest requests first and keeps what was learned", () => {
  const stored = [
    { url: "https://a.test/old", json: true, seenAt: 1 },
    { url: "https://a.test/slots", json: true, seenAt: 1 },
  ];
  expect(mergeCandidates(stored, ["https://a.test/slots", "https://a.test/new"], 9)).toEqual([
    { url: "https://a.test/slots", json: true, seenAt: 9 },
    { url: "https://a.test/new", json: null, seenAt: 9 },
    { url: "https://a.test/old", json: true, seenAt: 1 },
  ]);
});
