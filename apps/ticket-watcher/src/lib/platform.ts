import { createLogger } from "@repo/extension-kit/logger";
import { type Browser, browser } from "wxt/browser";
import { messaging } from "./protocol";
import { playAlert } from "./sound";

/**
 * What differs between the two builds, in one place:
 * - Chrome (MV3): a service worker without DOM. The clock and the sound live in an offscreen
 *   document; `power` keeps the computer awake; tabs are marked not discardable.
 * - Firefox (MV2): a persistent background page, which has a DOM and is never stopped: it runs
 *   the clock and plays the sound itself. Firefox has no `offscreen`, `power`, `autoDiscardable`
 *   nor notification buttons.
 * `import.meta.env.FIREFOX` is replaced at build time, so each build only keeps its own branch.
 */
export const IS_FIREFOX = import.meta.env.FIREFOX === true;

const log = createLogger("platform");
const OFFSCREEN_URL = "/offscreen.html";

// ---------------------------------------------------------------------------------------------
// Chrome: offscreen document
// ---------------------------------------------------------------------------------------------

let creatingOffscreen: Promise<void> | null = null;

async function hasOffscreen(): Promise<boolean> {
  const contexts = await browser.runtime.getContexts({
    contextTypes: [browser.runtime.ContextType.OFFSCREEN_DOCUMENT],
  });
  return contexts.length > 0;
}

async function ensureOffscreen(): Promise<void> {
  if (await hasOffscreen()) {
    return;
  }
  creatingOffscreen ??= browser.offscreen
    .createDocument({
      url: browser.runtime.getURL(OFFSCREEN_URL),
      reasons: [browser.offscreen.Reason.WORKERS, browser.offscreen.Reason.AUDIO_PLAYBACK],
      justification: "Clock for ticket checks every few seconds, and the alert sound.",
    })
    .finally(() => {
      creatingOffscreen = null;
    });
  await creatingOffscreen;
}

async function closeOffscreen(): Promise<void> {
  if (await hasOffscreen()) {
    await browser.offscreen.closeDocument();
  }
}

// ---------------------------------------------------------------------------------------------
// Firefox: clock in the persistent background page
// ---------------------------------------------------------------------------------------------

let pageTimer: ReturnType<typeof setInterval> | null = null;
let pageRate = 0;
let onPageTick: ((at: number) => void) | null = null;

/** Firefox: what the background page's own clock calls (the Chrome clock sends `tick`). */
export function setTickHandler(handler: (at: number) => void): void {
  onPageTick = handler;
}

// ---------------------------------------------------------------------------------------------
// Shared API
// ---------------------------------------------------------------------------------------------

/** Starts the clock (or changes its period) and keeps the computer awake. */
export async function startClock(ms: number): Promise<void> {
  if (IS_FIREFOX) {
    if (pageTimer === null || pageRate !== ms) {
      if (pageTimer !== null) {
        clearInterval(pageTimer);
      }
      pageTimer = setInterval(() => onPageTick?.(Date.now()), ms);
      pageRate = ms;
    }
    return;
  }
  await ensureOffscreen();
  browser.power.requestKeepAwake("system");
  await messaging
    .sendMessage("setTickRate", { ms })
    .catch((error: unknown) => log.debug("tick rate not set", error));
}

export async function stopClock(): Promise<void> {
  if (IS_FIREFOX) {
    if (pageTimer !== null) {
      clearInterval(pageTimer);
    }
    pageTimer = null;
    pageRate = 0;
    return;
  }
  browser.power.releaseKeepAwake();
  await closeOffscreen();
}

export async function playSound(kind: "available" | "blocked"): Promise<void> {
  if (IS_FIREFOX) {
    await playAlert(new AudioContext(), kind);
    return;
  }
  await ensureOffscreen();
  await messaging.sendMessage("playSound", { kind });
}

/**
 * Brings a window to the front. Its state is only changed to restore a minimized window: forcing
 * `normal` on a maximized or fullscreen window would resize it.
 */
export async function focusWindow(windowId: number): Promise<void> {
  const { state } = await browser.windows.get(windowId);
  await browser.windows.update(windowId, {
    focused: true,
    ...(state === "minimized" && { state: "normal" as const }),
  });
}

/** Chrome may discard a background tab to save memory, and a discarded tab cannot be read. */
export async function keepLoaded(tabId: number): Promise<void> {
  if (!IS_FIREFOX) {
    await browser.tabs.update(tabId, { autoDiscardable: false });
  }
}

export async function setBadge(text: string, color: string): Promise<void> {
  // MV2 (Firefox) names the toolbar button `browserAction`.
  const action = IS_FIREFOX ? browser.browserAction : browser.action;
  await action.setBadgeText({ text });
  await action.setBadgeBackgroundColor({ color });
}

/** Notification options Firefox does not support (it rejects them). */
export function notificationExtras(
  buttons: readonly string[],
  sticky: boolean,
): { requireInteraction?: boolean; buttons?: { title: string }[] } {
  return IS_FIREFOX
    ? {}
    : { requireInteraction: sticky, buttons: buttons.map((title) => ({ title })) };
}

/** Firefox only (140+): data the alerts send to ntfy / Telegram, declared in `wxt.config.ts`. */
const REMOTE_DATA = ["browsingActivity", "websiteContent"];

/**
 * Permission request for remote push channels: their hosts, and on Firefox the consent to send
 * the page's URL and text there (Firefox's built-in data consent).
 */
export function remotePermissions(
  origins: string[],
): Browser.permissions.Permissions & { data_collection?: string[] } {
  return IS_FIREFOX ? { origins, data_collection: REMOTE_DATA } : { origins };
}
