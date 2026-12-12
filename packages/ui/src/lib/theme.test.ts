import { describe, expect, test } from "bun:test";
import { applyTheme, resolveTheme } from "./theme";

describe("resolveTheme", () => {
  test("follows the OS for 'system'", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });

  test("forces explicit preferences", () => {
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("light", true)).toBe("light");
  });
});

describe("applyTheme", () => {
  test("toggles the dark class on the given root", () => {
    const root = document.createElement("div");
    const cleanup = applyTheme("dark", root);
    expect(root.classList.contains("dark")).toBe(true);
    applyTheme("light", root)();
    expect(root.classList.contains("dark")).toBe(false);
    cleanup();
  });
});
