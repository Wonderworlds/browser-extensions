import { expect, test } from "bun:test";
import { formatDuration, formatRatio } from "./format";

test.each([
  [5300, "en", "5.3 sec"],
  [42_000, "en", "42 sec"],
  [72_000, "en", "1 min 12 sec"],
  [120_000, "en", "2 min"],
  [3_960_000, "en", "1 hr 6 min"],
  [5300, "fr", "5,3 s"],
])("formatDuration(%p, %p) -> %p", (ms, locale, expected) => {
  expect(formatDuration(ms, locale).replace(/\s/g, " ")).toBe(expected);
});

test("formatRatio", () => {
  expect(formatRatio(11.6, "en")).toBe("12");
  expect(formatRatio(1.46, "fr")).toBe("1,5");
});
