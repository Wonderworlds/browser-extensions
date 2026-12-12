import { expect, test } from "bun:test";
import { specFromLegacyRule } from "./spec";

test.each([
  [null, { source: "site" }],
  [
    { kind: "text-present", pattern: "dispo" },
    { source: "page", condition: { kind: "text-appears", text: "dispo", regex: true } },
  ],
  [
    { kind: "text-absent", pattern: "Complet" },
    { source: "page", condition: { kind: "text-disappears", text: "Complet", regex: true } },
  ],
  [
    { kind: "selector-enabled", selector: ".buy" },
    { source: "page", condition: { kind: "selector-enabled", selector: ".buy" } },
  ],
  [{ kind: "nonsense" }, { source: "site" }],
] as const)("legacy rule %p migrates", (rule, expected) => {
  expect(specFromLegacyRule(rule)).toEqual(expected);
});
