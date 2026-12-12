import { expect, test } from "bun:test";
import { html } from "../strategies/test-utils";
import { pickSelector } from "./selector";

const doc = html(`<body>
  <main>
    <section id="offers"><p>Complet</p></section>
    <div class="calendar css-1x2y3z"><ul><li>Lun</li><li>Mar</li></ul></div>
    <div class="card"><span>a</span></div><div class="card"><span>b</span></div>
    <button data-testid="buy">Réserver</button>
  </main>
</body>`);
const get = (selector: string) => {
  const element = doc.querySelector(selector);
  if (!element) {
    throw new Error(selector);
  }
  return element;
};

test.each([
  ["#offers", "#offers"],
  ["#offers > p", "#offers > p"],
  ["button", 'button[data-testid="buy"]'],
  [".calendar", "div.calendar"],
  [".calendar li:nth-of-type(2)", "main > div:nth-of-type(1) > ul > li:nth-of-type(2)"],
] as const)("%p -> %p", (target, expected) => {
  const element = get(target);
  const selector = pickSelector(element);
  expect(selector).not.toBeNull();
  expect(doc.querySelector(selector ?? "")).toBe(element);
  if (expected !== target || expected.startsWith("#")) {
    expect(selector).toBe(expected);
  }
});
