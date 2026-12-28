/** What the browser of this build can do. Decided at build time: `wxt build -b <browser>`. */

export type BrowserName = "Chrome" | "Firefox" | "Opera";

export const BROWSER_NAME: BrowserName = import.meta.env.FIREFOX
  ? "Firefox"
  : import.meta.env.OPERA
    ? "Opera"
    : "Chrome";

/**
 * A docked panel is a frame, and the page is narrowed to make room for it. Otherwise it is the
 * browser's side panel. Firefox forbids a page to open its sidebar; Opera has no
 * `chrome.sidePanel`, and only the user can open its sidebar (`sidebar_action`).
 */
export const DOCKS_IN_PAGE: boolean = BROWSER_NAME !== "Chrome";
