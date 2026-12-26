import { browser } from "wxt/browser";
import { messaging } from "./protocol";

/**
 * Docks the panel. Must be called directly in a click handler, without any `await` before: Chrome
 * only opens its side panel in response to a user gesture, which a message would lose. Firefox
 * forbids it from a frame displayed in a page: there, the page itself is narrowed.
 */
export async function dockPanel(tabId: number): Promise<void> {
  if (!import.meta.env.FIREFOX) {
    await browser.sidePanel.open({ tabId });
  }
  await messaging.sendMessage("panel.dock", { tabId, docked: true });
}
