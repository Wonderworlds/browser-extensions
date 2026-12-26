import { type Browser, browser } from "wxt/browser";
import { log } from "./log";

export type Tab = Browser.tabs.Tab;

export const IS_FIREFOX = import.meta.env.FIREFOX === true;

/** Firefox only, absent from the types. */
interface SidebarAction {
  open(): Promise<void>;
}
const sidebarAction = (): SidebarAction | undefined =>
  (browser as unknown as { sidebarAction?: SidebarAction }).sidebarAction;

/**
 * Opens the browser's own panel, for pages where nothing can be displayed. Browsers require a
 * user gesture: never call it after an `await`.
 */
export function openNativePanel(tabId: number): Promise<void> {
  const opened = IS_FIREFOX ? sidebarAction()?.open() : browser.sidePanel.open({ tabId });
  return opened ?? Promise.resolve();
}

/** Chrome: is the side panel displayed in the window of this tab? */
export async function hasNativePanel(tabId: number): Promise<boolean> {
  if (IS_FIREFOX) {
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
  if (IS_FIREFOX || typeof browser.sidePanel.close !== "function") {
    return;
  }
  try {
    const { windowId } = await browser.tabs.get(tabId);
    await browser.sidePanel.close({ windowId });
  } catch (error) {
    log.debug("side panel not closed", error);
  }
}

/** Chrome: when the panel is docked, the toolbar icon opens and closes the side panel. */
export async function syncIconBehavior(docked: boolean): Promise<void> {
  if (!IS_FIREFOX) {
    await browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: docked });
  }
}
