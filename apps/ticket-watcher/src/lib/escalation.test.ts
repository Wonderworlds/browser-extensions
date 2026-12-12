import { expect, test } from "bun:test";
import { onBlocked, PASSIVE_ATTEMPTS } from "./escalation";
import type { BlockState } from "./model";

test("waits passively, then notifies once, then only observes", () => {
  const actions: string[] = [];
  let block: BlockState | null = null;
  for (let i = 0; i < PASSIVE_ATTEMPTS + 3; i++) {
    const next = onBlocked(block, "challenge", 1000 + i);
    actions.push(next.action);
    block = next.block;
  }
  expect(actions).toEqual([
    "passive-wait",
    "passive-wait",
    "passive-wait",
    "notify",
    "observe",
    "observe",
  ]);
  expect(block?.since).toBe(1000);
});

test("a waiting room is never reloaded: the user is told at once", () => {
  const { action, block } = onBlocked(null, "queue", 0);
  expect(action).toBe("notify");
  expect(block.notified).toBe(true);
  expect(onBlocked(block, "queue", 1).action).toBe("observe");
});
