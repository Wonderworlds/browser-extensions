import { describe, expect, test } from "bun:test";
import type { TabMode } from "./model";
import {
  classifyTab,
  MAX_SAMPLES,
  measurePace,
  median,
  pushSample,
  shouldSuggestDedicatedWindow,
} from "./throttle";

test("pushSample keeps the last samples", () => {
  let samples: number[] = [];
  for (let i = 0; i < MAX_SAMPLES + 5; i++) {
    samples = pushSample(samples, i);
  }
  expect(samples).toHaveLength(MAX_SAMPLES);
  expect(samples[0]).toBe(5);
});

test("median", () => {
  expect(median([])).toBeNull();
  expect(median([3, 1, 2])).toBe(2);
  expect(median([4, 1, 3, 2])).toBe(2.5);
});

describe("measurePace", () => {
  test("needs a few samples", () => {
    expect(measurePace([5000, 5000], 5000).observedMs).toBeNull();
  });

  test("dedicated window: on pace", () => {
    const pace = measurePace([5200, 4900, 5100, 5300], 5000);
    expect(pace.slow).toBe(false);
    expect(pace.ratio).toBeCloseTo(1.03, 1);
  });

  test("background tab: throttled to a minute", () => {
    const pace = measurePace([58_000, 61_000, 60_000], 5000);
    expect(pace.slow).toBe(true);
    expect(pace.ratio).toBe(12);
  });
});

test.each([
  [{ active: true, windowTabCount: 1, windowState: "normal" }, "dedicated"],
  [{ active: true, windowTabCount: 6, windowState: "maximized" }, "shared"],
  [{ active: false, windowTabCount: 6, windowState: "normal" }, "background"],
  [{ active: true, windowTabCount: 1, windowState: "minimized" }, "minimized"],
] as const)("classifyTab(%p) -> %p", (placement, mode) => {
  expect(classifyTab(placement)).toBe(mode);
});

test.each([
  ["background", false, true],
  ["minimized", false, true],
  ["shared", false, false],
  ["shared", true, true],
  ["dedicated", true, false],
  ["unknown", false, false],
] as const)("shouldSuggestDedicatedWindow(%p, slow=%p) -> %p", (mode, slow, expected) => {
  const pace = { observedMs: null, ratio: null, slow };
  expect(shouldSuggestDedicatedWindow(mode as TabMode, pace)).toBe(expected);
});
