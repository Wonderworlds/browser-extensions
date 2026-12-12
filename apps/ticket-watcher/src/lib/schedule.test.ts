import { expect, test } from "bun:test";
import {
  blockRetryDelayMs,
  errorBackoffMs,
  MAX_BLOCK_BACKOFF_MS,
  MAX_ERROR_BACKOFF_MS,
  nextCheckAt,
  withJitter,
} from "./schedule";

test("withJitter stays within ±20 %", () => {
  expect(withJitter(5000, 0)).toBe(4000);
  expect(withJitter(5000, 0.5)).toBe(5000);
  expect(withJitter(5000, 0.999_999)).toBe(6000);
});

test("errorBackoffMs doubles and caps", () => {
  expect(errorBackoffMs(5000, 0)).toBe(5000);
  expect(errorBackoffMs(5000, 1)).toBe(10_000);
  expect(errorBackoffMs(5000, 3)).toBe(40_000);
  expect(errorBackoffMs(5000, 50)).toBe(MAX_ERROR_BACKOFF_MS);
});

test("blockRetryDelayMs doubles per attempt and caps", () => {
  expect(blockRetryDelayMs(5000, 1)).toBe(10_000);
  expect(blockRetryDelayMs(5000, 2)).toBe(20_000);
  expect(blockRetryDelayMs(60_000, 5)).toBe(MAX_BLOCK_BACKOFF_MS);
});

test("nextCheckAt adds the jittered, backed-off delay", () => {
  expect(nextCheckAt(1000, 5000, 0, 0.5)).toBe(6000);
  expect(nextCheckAt(1000, 5000, 1, 0.5)).toBe(11_000);
});
