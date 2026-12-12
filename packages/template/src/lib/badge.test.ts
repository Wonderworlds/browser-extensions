import { expect, test } from "bun:test";
import { formatBadgeText } from "./badge";

test.each([
  [0, ""],
  [-1, ""],
  [7, "7"],
  [99, "99"],
  [100, "99+"],
])("formatBadgeText(%p) -> %p", (count, expected) => {
  expect(formatBadgeText(count)).toBe(expected);
});
