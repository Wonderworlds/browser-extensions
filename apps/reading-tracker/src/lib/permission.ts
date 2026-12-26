import { browser } from "wxt/browser";
import { originPattern } from "@/lib/engine/origins";

/** false in Firefox for a frame displayed in a page: it only has the APIs of a content script. */
export const canAskPermission = (): boolean => typeof browser.permissions?.request === "function";

/**
 * Shows the browser's permission prompt. Must be called directly in a click handler, without any
 * `await` before.
 */
export function askPermission(origins: readonly string[]): Promise<boolean> {
  return browser.permissions.request({ origins: [...new Set(origins.map(originPattern))] });
}
