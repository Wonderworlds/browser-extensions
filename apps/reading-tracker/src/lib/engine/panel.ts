import { type Browser, browser } from "wxt/browser";
import { setLanguage, t } from "../i18n";
import { settings, tabStates } from "../storage";
import type { TabState } from "../tab-state";
import { BROWSER_NAME, DOCKS_IN_PAGE } from "../target";
import { askSite } from "./follow-site";
import { log } from "./log";
import { openOptions } from "./nav";
import { isScriptable, originOf } from "./origins";
import {
  closeNativePanel,
  hasNativePanel,
  openIfDocked,
  openNativePanel,
  type Tab,
} from "./platform";
import { SITE_TOASTS } from "./questions";
import { followedSite } from "./sites";
import { transact } from "./store";
import { ensureContent, pushView } from "./view";
import { refreshPage } from "./visits";

/** Toolbar icon, panel and context menu. */

const stateOf = (tabId: number) => transact(tabId, (transaction) => transaction.tab(tabId));

const patchTab = (tabId: number, patch: Partial<TabState>) =>
  transact(tabId, async (transaction) =>
    transaction.setTab(tabId, { ...(await transaction.tab(tabId)), ...patch }),
  );

async function toggle(tabId: number, origin: string): Promise<void> {
  const state = await stateOf(tabId);
  const asking = state.toast !== null && SITE_TOASTS.includes(state.toast.kind);
  // The state may be the one of a page left since: only what is displayed can be closed.
  if ((state.panelOpen || asking) && (await pushView(tabId, state))) {
    await patchTab(tabId, { panelOpen: false, ...(asking ? { toast: null } : {}) });
    return;
  }
  const library = await transact(tabId, (transaction) => transaction.library());
  if (await followedSite(library, origin)) {
    if (await ensureContent(tabId, state)) {
      await patchTab(tabId, { panelOpen: true });
    }
    return;
  }
  await askSite(tabId, origin, true);
}

/** Toolbar icon and its keyboard shortcut. Synchronous part first: opening needs the gesture. */
export async function onIconClicked(tab: Tab): Promise<void> {
  const { id, url } = tab;
  if (id === undefined) {
    return;
  }
  const origin = originOf(url);
  if (!isScriptable(url) || origin === null) {
    // Opera cannot open its sidebar for an extension: the library opens in a tab instead.
    await (BROWSER_NAME === "Opera" ? openOptions("library", id) : openNativePanel(id));
    return;
  }
  if (DOCKS_IN_PAGE) {
    await toggle(id, origin);
    return;
  }
  await new Promise<void>((resolve, reject) => {
    openIfDocked(tab, (docked, wasOpen) => {
      (docked ? toggleDocked(id, origin, wasOpen) : toggle(id, origin)).then(resolve, reject);
    });
  });
}

/** The side panel was just opened, if it was not already. */
async function toggleDocked(
  tabId: number,
  origin: string,
  wasOpen: Promise<boolean>,
): Promise<void> {
  const opened = !(await wasOpen);
  const state = await stateOf(tabId);
  const asking = state.toast !== null && SITE_TOASTS.includes(state.toast.kind);
  if (asking && (await pushView(tabId, state))) {
    if (!opened) {
      await patchTab(tabId, { toast: null });
      await closeNativePanel(tabId);
    }
    return;
  }
  const library = await transact(tabId, (transaction) => transaction.library());
  if (!(await followedSite(library, origin))) {
    await askSite(tabId, origin, false);
  } else if (!opened) {
    await closeNativePanel(tabId);
  }
}

export async function showPanel(tabId: number, workId?: string): Promise<void> {
  if (workId) {
    await patchTab(tabId, { panelWork: { workId, at: Date.now() } });
  }
  const { docked } = await settings.getValue();
  if (docked && !DOCKS_IN_PAGE) {
    if (await hasNativePanel(tabId)) {
      return;
    }
    try {
      await openNativePanel(tabId);
      return;
    } catch (error) {
      log.debug("side panel refused, shown in the page", error);
    }
  }
  if (await ensureContent(tabId, await stateOf(tabId))) {
    await patchTab(tabId, { panelOpen: true });
  }
}

export async function closePanel(tabId: number): Promise<void> {
  await patchTab(tabId, { panelOpen: false });
  if ((await settings.getValue()).docked) {
    await closeNativePanel(tabId);
  }
}

/** Displays again the frames of every tab, after the setting changed. */
async function refreshViews(): Promise<void> {
  const states = await tabStates.getValue();
  const open = Object.entries(states).filter(([, state]) => state.panelOpen);
  await Promise.all(open.map(([tabId, state]) => pushView(Number(tabId), state)));
}

export async function dockPanel(tabId: number, docked: boolean): Promise<void> {
  await settings.setValue({ ...(await settings.getValue()), docked });
  if (DOCKS_IN_PAGE) {
    await patchTab(tabId, { panelOpen: true });
    await refreshViews();
    return;
  }
  if (docked) {
    // The browser's side panel replaces the floating one in every tab.
    await transact(tabId, async (transaction) => {
      for (const [key, tab] of Object.entries(await transaction.tabs())) {
        if (tab.panelOpen) {
          await transaction.setTab(Number(key), { ...tab, panelOpen: false });
        }
      }
    });
    return;
  }
  await closeNativePanel(tabId);
  const shown = await ensureContent(tabId, await stateOf(tabId));
  await patchTab(tabId, { panelOpen: shown });
}

const MENU_ID = "follow-site";

/** Also when the language changes. */
export async function createMenu(): Promise<void> {
  setLanguage((await settings.getValue()).language);
  await browser.action.setTitle({ title: t("actionTitle") });
  await browser.contextMenus.removeAll();
  browser.contextMenus.create({
    id: MENU_ID,
    title: t("bgFollowSite"),
    contexts: ["page", "action"],
    documentUrlPatterns: ["http://*/*", "https://*/*"],
  });
}

/** "Follow this site": asks for the site, or offers the work of a site already followed. */
export async function onMenuClicked(
  { menuItemId }: Browser.contextMenus.OnClickData,
  tab: Tab | undefined,
): Promise<void> {
  const origin = originOf(tab?.url);
  if (menuItemId !== MENU_ID || tab?.id === undefined || !origin || !isScriptable(tab.url)) {
    return;
  }
  const { id } = tab;
  const library = await transact(id, (transaction) => transaction.library());
  if (await followedSite(library, origin)) {
    await refreshPage(id, { force: true, siteAdded: true });
  } else {
    await askSite(id, origin, false);
  }
}
