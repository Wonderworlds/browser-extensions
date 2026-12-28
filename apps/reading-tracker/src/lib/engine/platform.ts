import { type Browser, browser } from "wxt/browser";
import { settingsSchema } from "../storage";
import { BROWSER_NAME, DOCKS_IN_PAGE } from "../target";
import { log } from "./log";

export type Tab = Browser.tabs.Tab;

/** Firefox only, absent from the types. */
interface SidebarAction {
  open(): Promise<void>;
}
const sidebarAction = (): SidebarAction | undefined =>
  (browser as unknown as { sidebarAction?: SidebarAction }).sidebarAction;

/**
 * Opens the browser's own panel, for pages where nothing can be displayed. Browsers require a
 * user gesture: never call it after an `await`. Opera has none that an extension can open.
 */
export function openNativePanel(tabId: number): Promise<void> {
  if (!DOCKS_IN_PAGE) {
    return browser.sidePanel.open({ tabId });
  }
  return (BROWSER_NAME === "Firefox" && sidebarAction()?.open()) || Promise.resolve();
}

/** Chrome: is the side panel displayed in the window of this tab? */
export async function hasNativePanel(tabId: number): Promise<boolean> {
  if (DOCKS_IN_PAGE) {
    return false;
  }
  try {
    const { windowId } = await browser.tabs.get(tabId);
    const panels = await browser.runtime.getContexts({ contextTypes: ["SIDE_PANEL"] });
    return panels.some((panel) => panel.windowId === windowId);
  } catch {
    return false;
  }
}

/** Before Chrome 141 the panel can only close itself. */
export async function closeNativePanel(tabId: number): Promise<void> {
  if (DOCKS_IN_PAGE || typeof browser.sidePanel.close !== "function") {
    return;
  }
  try {
    const { windowId } = await browser.tabs.get(tabId);
    await browser.sidePanel.close({ windowId });
  } catch (error) {
    log.debug("side panel not closed", error);
  }
}

/**
 * Chrome: the icon always tells the extension. If the browser opened the side panel by itself, the
 * click would not be received and would not give access to the page: a new site could not be added.
 */
export async function ownIconClicks(): Promise<void> {
  if (!DOCKS_IN_PAGE) {
    await browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
  }
}

/**
 * Chrome, from a click on the icon: opens the side panel if the panel is docked, then calls `next`
 * with what it was before. A callback and not a promise: after an `await`, Chrome no longer
 * considers that the user clicked and refuses to open the panel.
 */
export function openIfDocked(
  { id = 0, windowId }: Tab,
  next: (docked: boolean, wasOpen: Promise<boolean>) => void,
): void {
  browser.storage.local.get("settings", (stored: Record<string, unknown>) => {
    const docked = settingsSchema.safeParse(stored["settings"]).data?.docked === true;
    if (!docked) {
      next(false, Promise.resolve(false));
      return;
    }
    // Asked before opening, so answered before.
    const wasOpen = browser.runtime
      .getContexts({ contextTypes: ["SIDE_PANEL"] })
      .then((panels) => panels.some((panel) => panel.windowId === windowId));
    openNativePanel(id).catch((error: unknown) => log.error("side panel not opened", error));
    next(true, wasOpen);
  });
}
