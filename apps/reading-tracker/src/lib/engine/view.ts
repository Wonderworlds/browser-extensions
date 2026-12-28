import { browser } from "wxt/browser";
import type { PageAnalysis } from "../model";
import { messaging, type PageView } from "../protocol";
import { settings } from "../storage";
import type { TabState } from "../tab-state";
import { DOCKS_IN_PAGE } from "../target";
import { log } from "./log";
import { CARRIED } from "./questions";

/** Exchanges with the content script of a tab. Every call fails when the tab has none. */

export const PAGE_SCRIPT = "/content-scripts/page.js";

/**
 * Frames to display. In Chrome a docked panel is the browser's side panel, so a panel open "in the
 * page" always floats; Firefox and Opera narrow the page instead.
 */
export function pageView(
  tab: Pick<TabState, "panelOpen" | "toast" | "url" | "analysis">,
  docked: boolean,
  docksInPage = DOCKS_IN_PAGE,
): PageView {
  const open = docked && docksInPage ? "docked" : "floating";
  // A page that was never read has no address here: its question is about the site.
  const isAbout = tab.toast !== null && !CARRIED.includes(tab.toast.kind) && tab.analysis !== null;
  return {
    panel: tab.panelOpen ? open : "closed",
    toast: tab.toast !== null,
    about: isAbout ? tab.url : null,
  };
}

/** Nothing to tell the page. A question kept for the next page is news: it can now be displayed. */
export function isSameView(before: TabState, after: TabState): boolean {
  const [a, b] = [pageView(before, false), pageView(after, false)];
  return a.panel === b.panel && a.toast === b.toast && a.about === b.about;
}

/** Only the page itself: the extension's own frames of the tab must not receive the message. */
const topFrame = (tabId: number) => ({ tabId, frameId: 0 });

/** Displays the frames of the tab. false when it has no content script. */
export async function pushView(tabId: number, tab: TabState): Promise<boolean> {
  const { docked } = await settings.getValue();
  try {
    await messaging.sendMessage("content.view", pageView(tab, docked), topFrame(tabId));
    return true;
  } catch {
    return false;
  }
}

export async function toContent<T>(
  tabId: number,
  call: (target: ReturnType<typeof topFrame>) => Promise<T>,
) {
  try {
    return { value: await call(topFrame(tabId)) };
  } catch (error) {
    log.debug(`tab ${tabId} did not answer`, error);
    return null;
  }
}

export async function inject(tabId: number): Promise<boolean> {
  try {
    await browser.scripting.executeScript({ target: { tabId }, files: [PAGE_SCRIPT] });
    return true;
  } catch (error) {
    log.debug(`tab ${tabId} cannot be scripted`, error);
    return false;
  }
}

/** Makes sure that the tab has a content script. false when the browser refuses it. */
export async function ensureContent(tabId: number, tab: TabState): Promise<boolean> {
  return (await pushView(tabId, tab)) || inject(tabId);
}

const RETRIES = [0, 100, 300, 600];

/** Reads the page. A script just injected may need a moment to answer. */
export async function readPage(tabId: number, tab: TabState): Promise<PageAnalysis | null> {
  if (!(await ensureContent(tabId, tab))) {
    return null;
  }
  for (const delay of RETRIES) {
    if (delay > 0) {
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
    const answer = await toContent(tabId, (target) =>
      messaging.sendMessage("content.analyse", undefined, target),
    );
    if (answer) {
      return answer.value;
    }
  }
  return null;
}
