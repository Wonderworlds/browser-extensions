import { expect, test } from "bun:test";
import { colorFromName, parseHexColor, renderIcon } from "./generate-icons";

test("parseHexColor", () => {
  expect(parseHexColor("#2563eb")).toEqual([0x25, 0x63, 0xeb]);
  expect(() => parseHexColor("blue")).toThrow();
});

test("colorFromName is deterministic and valid", () => {
  expect(colorFromName("tab-manager")).toBe(colorFromName("tab-manager"));
  expect(colorFromName("tab-manager")).toMatch(/^#[0-9a-f]{6}$/);
});

test("renderIcon produces a PNG", () => {
  const png = renderIcon(16, [0, 0, 0]);
  expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
});
