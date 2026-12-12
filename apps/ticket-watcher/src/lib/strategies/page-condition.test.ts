import { expect, test } from "bun:test";
import type { PageCondition } from "@/lib/model";
import { evaluatePageCondition, numberNextTo } from "./page-condition";
import { html } from "./test-utils";

const doc = html(`<body>
  <div class="offer"><button class="buy" disabled>Réserver</button></div>
  <p class="banner">Complet</p>
  <p>Places disponibles : 3</p>
  <ul><li>Available</li><li>Available</li></ul>
</body>`);

test.each([
  [{ kind: "selector-present", selector: ".offer" }, "available", "selectorFound"],
  [{ kind: "selector-present", selector: ".nope" }, "unavailable", "selectorMissing"],
  [{ kind: "selector-absent", selector: ".banner" }, "unavailable", "selectorStillPresent"],
  [{ kind: "selector-absent", selector: ".nope" }, "available", "selectorGone"],
  [{ kind: "selector-enabled", selector: ".buy" }, "unavailable", "selectorDisabled"],
  [{ kind: "selector-present", selector: "[[" }, "unknown", "invalidSelector"],
  [{ kind: "text-appears", text: "complet", regex: false }, "available", "textFound"],
  [{ kind: "text-appears", text: "compl.t", regex: false }, "unavailable", "textMissing"],
  [{ kind: "text-appears", text: "compl.t", regex: true }, "available", "textFound"],
  [{ kind: "text-appears", text: "(", regex: true }, "unknown", "invalidPattern"],
  [{ kind: "text-disappears", text: "Complet", regex: false }, "unavailable", "textFound"],
  [{ kind: "text-disappears", text: "Épuisé", regex: false }, "available", "textMissing"],
  [
    { kind: "count-at-least", text: "places disponibles", count: "number", min: 2 },
    "available",
    "countReached",
  ],
  [
    { kind: "count-at-least", text: "places disponibles", count: "number", min: 5 },
    "unavailable",
    "countBelow",
  ],
  [
    { kind: "count-at-least", text: "available", count: "occurrences", min: 2 },
    "available",
    "countReached",
  ],
  [{ kind: "count-at-least", text: "sièges", count: "number", min: 1 }, "unknown", "textMissing"],
] as const)("%p -> %p", (condition, state, reason) => {
  expect(evaluatePageCondition(doc, condition as PageCondition)).toMatchObject({ state, reason });
});

test.each([
  ["Il reste 3 places", "places", 3],
  ["Places : 12", "places", 12],
  ["Places disponibles (1 200)", "places disponibles", 1200],
  ["0 place disponible", "place", 0],
  ["Aucune place", "place", null],
] as const)("numberNextTo(%p, %p) -> %p", (text, label, expected) => {
  expect(numberNextTo(text, label)).toBe(expected);
});
