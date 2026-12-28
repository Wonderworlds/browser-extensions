import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { ContentScriptContext } from "wxt/utils/content-script-context";
import { clampHeight, createFrames, toastPlace } from "./frames";

const root = document.documentElement;
const hosts = () => [...root.children].filter((e) => e.tagName === "DIV");
let ctx = new ContentScriptContext("frames-test");

const setup = () => {
  ctx = new ContentScriptContext("frames-test");
  return createFrames(ctx, { panel: "Panel", toast: "Toast" });
};

beforeEach(() => {
  // happy-dom reports that it does not load frames.
  spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  mock.restore();
  ctx.abort();
  root.removeAttribute("style");
});

test("the height asked by the toast is limited to the window", () => {
  expect(clampHeight(120.2, 800)).toBe(121);
  expect(clampHeight(9_000, 800)).toBe(776);
  expect(clampHeight(-5, 800)).toBeNull();
  expect(clampHeight(Number.NaN, 800)).toBeNull();
  expect(clampHeight("120", 800)).toBeNull();
});

test("the toast stays in the window, left of the panel when there is room", () => {
  expect(toastPlace("closed", 1_400)).toEqual({ width: 380, right: 12 });
  expect(toastPlace("floating", 1_400)).toEqual({ width: 380, right: 384 });
  expect(toastPlace("docked", 1_400)).toEqual({ width: 380, right: 372 });
  expect(toastPlace("floating", 600)).toEqual({ width: 380, right: 12 });
  expect(toastPlace("closed", 320)).toEqual({ width: 296, right: 12 });
});

test("nothing is added to the page while there is nothing to show", () => {
  const frames = setup();
  frames.show({ panel: "closed", toast: false });
  expect(hosts()).toHaveLength(0);
  frames.show({ panel: "floating", toast: true });
  expect(hosts()).toHaveLength(1);
  expect(hosts()[0]?.shadowRoot).toBeNull();
  frames.show({ panel: "closed", toast: false });
  expect(hosts()).toHaveLength(0);
});

test("the page is narrowed only while docked, then given back as it was", () => {
  root.setAttribute("style", "margin-right: 4px; color: red;");
  const frames = setup();
  frames.show({ panel: "floating", toast: false });
  expect(root.style.marginRight).toBe("4px");
  frames.show({ panel: "docked", toast: false });
  frames.show({ panel: "docked", toast: true });
  expect(root.style.marginRight).toBe("360px");
  frames.show({ panel: "closed", toast: false });
  expect(root.style.marginRight).toBe("4px");
  expect(root.style.color).toBe("red");
});

test("everything is removed when the extension stops", () => {
  setup().show({ panel: "docked", toast: true });
  ctx.abort();
  expect(hosts()).toHaveLength(0);
  expect(root.hasAttribute("style")).toBe(false);
});
