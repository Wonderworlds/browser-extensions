import { expect, test } from "bun:test";
import { EMPTY_TAB } from "../tab-state";
import { pageView } from "./view";

test("a docked panel is in the page only where the browser has no side panel to open", () => {
  const tab = { ...EMPTY_TAB, panelOpen: true };
  expect(pageView(tab, true, true).panel).toBe("docked");
  expect(pageView(tab, true, false).panel).toBe("floating");
  expect(pageView(tab, false, true).panel).toBe("floating");
  expect(pageView(EMPTY_TAB, true, true).panel).toBe("closed");
});
