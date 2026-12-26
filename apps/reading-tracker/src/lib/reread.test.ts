import { expect, test } from "bun:test";
import { progressLine, progressPercent, reachPercent, resumeLabel } from "@/components/work-text";
import { applyCommand, type Command } from "./commands";
import { EMPTY_LIBRARY, type Work, workSchema } from "./model";
import { currentRead, groupOf, isElsewhere, maxRead, nextChapter, resumeTarget } from "./progress";
import { makeSource, makeWork } from "./test-utils";

const chapters = Array.from({ length: 13 }, (_, i) => ({
  n: i + 1,
  url: `https://a.test/w/${i + 1}`,
}));
const position = {
  chapter: 13,
  page: 9,
  pages: 20,
  ratio: 0.45,
  url: "https://a.test/w/13",
  siteId: "site",
};
const saved = { ...position, at: 1 };
const start = makeWork({
  readThrough: 12,
  total: 20,
  state: "reading",
  position: saved,
  sources: [makeSource({ chapters })],
});
const run = (work: Work, ...commands: Command[]): Work => {
  const library = { ...EMPTY_LIBRARY, works: { [work.id]: work } };
  const after = commands.reduce((next, command) => applyCommand(next, command, 50), library);
  return after.works[work.id] as Work;
};
const reread = (chapter: number | null, finished = false): Command => ({
  type: "reread",
  id: start.id,
  chapter,
  finished,
});

test("works saved before rereading existed are still valid", () => {
  const { reread: _, ...old } = start;
  expect(workSchema.parse(old).reread).toBeNull();
});

test("reading again moves the last read, never the furthest one", () => {
  const work = run(start, reread(3, true));
  expect([currentRead(work), maxRead(work), nextChapter(work)]).toEqual([3, 12, 4]);
  expect(work.position).toEqual(saved);
  expect(work.history).toEqual([{ chapter: 3, at: 50 }]);
  expect(resumeTarget(work)).toMatchObject({ kind: "next", chapter: 4 });
  expect(resumeLabel(work)).toBe("Lire le chapitre 4");
  expect(progressLine(work)).toBe("Relecture : Ch. 4 à lire · max 12");
  expect([progressPercent(work), reachPercent(work)]).toEqual([15, 60]);
});

test("the page of the reading and the one of the rereading are kept apart", () => {
  const again = { ...position, chapter: 4, page: 5, url: "https://a.test/w/4" };
  const work = run(start, reread(3), { type: "setPosition", id: start.id, position: again });
  expect(resumeTarget(work)).toMatchObject({ kind: "position", chapter: 4 });
  const stopped = run(work, reread(null));
  expect(resumeTarget(stopped)).toMatchObject({ kind: "position", chapter: 13 });
  expect(resumeLabel(stopped)).toBe("Reprendre à la page 9");
});

test("rereading ends by itself at the furthest chapter", () => {
  expect(run(start, reread(11, true), reread(12, true)).reread).toBeNull();
});

test("a finished work read again is back among the current ones", () => {
  const done = makeWork({ state: "done", readThrough: 12 });
  expect(groupOf(done)).toBe("done");
  const work = run(done, reread(0));
  expect([groupOf(work), work.state]).toEqual(["reading", "done"]);
  expect([progressPercent(work), reachPercent(work)]).toEqual([0, 100]);
});

test("asks when the chapter opened is not the one expected", () => {
  // Normal reading, 12 read: the last one and the next one are expected.
  expect([3, 11, 12, 13, 14].map((n) => isElsewhere(start, n))).toEqual([
    true,
    true,
    false,
    false,
    true,
  ]);
  const work = run(start, reread(3));
  expect([2, 3, 4, 5, 13].map((n) => isElsewhere(work, n))).toEqual([
    true,
    false,
    false,
    true,
    true,
  ]);
});

test("merging two browsers keeps both the furthest progress and the last bookmark", () => {
  const here = run(start, reread(3));
  const there = { ...start, readThrough: 15, lastReadAt: 10 };
  const library = { ...EMPTY_LIBRARY, works: { [start.id]: here } };
  const file = { ...EMPTY_LIBRARY, works: { [start.id]: there } };
  const command: Command = { type: "importLibrary", library: file, mode: "merge" };
  const merged = applyCommand(library, command, 60).works[start.id] as Work;
  expect([currentRead(merged), maxRead(merged)]).toEqual([3, 15]);
});
