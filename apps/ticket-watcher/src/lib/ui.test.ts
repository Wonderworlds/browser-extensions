import { expect, test } from "bun:test";
import type { Watcher } from "./model";
import { originPattern, randomTopic, sortWatchers } from "./ui";

test.each([
  ["https://www.ticketmaster.fr/fr/x?y=1", "https://www.ticketmaster.fr/*"],
  ["http://localhost:4321/show", "http://localhost/*"],
  ["chrome://extensions", null],
  ["nonsense", null],
])("originPattern(%p) -> %p", (url, expected) => {
  expect(originPattern(url)).toBe(expected);
});

test("randomTopic is long and URL-safe", () => {
  const topic = randomTopic();
  expect(topic).toMatch(/^tw-[a-z0-9]{20}$/);
  expect(randomTopic()).not.toBe(topic);
});

test("sortWatchers: alerts first, paused last", () => {
  const watcher = (id: string, status: Watcher["status"], createdAt: number): Watcher => ({
    id,
    url: "https://example.com/",
    title: id,
    tabId: 1,
    strategy: "auto",
    mode: "auto",
    intervalSec: 5,
    spec: { source: "site" },
    editorMode: "easy",
    status,
    createdAt,
  });
  const sorted = sortWatchers([
    watcher("p", "paused", 1),
    watcher("r2", "running", 3),
    watcher("a", "available", 9),
    watcher("r1", "running", 2),
    watcher("b", "blocked", 1),
  ]);
  expect(sorted.map((w) => w.id)).toEqual(["a", "b", "r1", "r2", "p"]);
});
