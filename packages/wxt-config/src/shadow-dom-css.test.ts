import { describe, expect, test } from "bun:test";
import { addShadowDomPropertyFallback } from "./shadow-dom-css";

describe("addShadowDomPropertyFallback", () => {
  test("re-declares @property initial values on every element", () => {
    const css = `.shadow{box-shadow:var(--tw-shadow)}
@property --tw-shadow{syntax:"*";inherits:false;initial-value:0 0 #0000}
@property --tw-ring-color{syntax:"*";inherits:false}`;
    const out = addShadowDomPropertyFallback(css);
    expect(out.startsWith(css)).toBe(true);
    expect(out).toContain(
      "@layer properties{:host,*,::before,::after,::backdrop{--tw-shadow:0 0 #0000;--tw-ring-color:initial}}",
    );
  });

  test("leaves CSS without @property untouched", () => {
    expect(addShadowDomPropertyFallback(".a{color:red}")).toBe(".a{color:red}");
  });
});
