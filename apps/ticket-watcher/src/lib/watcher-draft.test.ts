import { expect, test } from "bun:test";
import { draftToPatch } from "./watcher-draft";

const draft = {
  title: " Concert ",
  strategy: "auto" as const,
  mode: "auto" as const,
  interval: "5",
  ruleKind: "none" as const,
  ruleValue: "",
};

test("a valid draft becomes a trimmed patch", () => {
  expect(draftToPatch(draft)).toEqual({
    title: "Concert",
    strategy: "auto",
    mode: "auto",
    intervalSec: 5,
    rule: null,
  });
});

test("rules carry a selector or a pattern", () => {
  expect(draftToPatch({ ...draft, ruleKind: "selector-enabled", ruleValue: ".buy" })?.rule).toEqual(
    {
      kind: "selector-enabled",
      selector: ".buy",
    },
  );
  expect(draftToPatch({ ...draft, ruleKind: "text-absent", ruleValue: "Complet" })?.rule).toEqual({
    kind: "text-absent",
    pattern: "Complet",
  });
});

test.each([
  { interval: "2" },
  { interval: "abc" },
  { ruleKind: "text-present" as const, ruleValue: "" },
])("invalid draft %p is refused", (change) => {
  expect(draftToPatch({ ...draft, ...change })).toBeNull();
});
