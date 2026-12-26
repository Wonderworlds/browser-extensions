import { browser } from "wxt/browser";
import type { Command } from "../commands";
import { hostOf, siteOfOrigin } from "./origins";
import { siteQuestion } from "./questions";
import { isAllowed, syncSites } from "./sites";
import { transact } from "./store";
import { ensureContent, readPage } from "./view";
import { refreshPage } from "./visits";

/** Flow 1: follow a site, with the permission of the browser. */

const WINDOW = { width: 420, height: 300 };

/** Asks "add this site?" in a page that the user has just designated (activeTab). */
export async function askSite(tabId: number, origin: string, withPanel: boolean): Promise<boolean> {
  const state = await transact((transaction) => transaction.tab(tabId));
  const analysis = await readPage(tabId, state);
  if (!analysis && !(await ensureContent(tabId, state))) {
    return false;
  }
  await transact(async (transaction) => {
    const library = await transaction.library();
    const tab = await transaction.tab(tabId);
    const known = Object.keys(library.works).length > 0 || siteOfOrigin(library.sites, origin);
    await transaction.setTab(tabId, {
      ...tab,
      url: analysis?.url ?? tab.url,
      analysis,
      siteId: null,
      workId: null,
      chapter: null,
      panelOpen: tab.panelOpen || (withPanel && Boolean(known)),
      toast: siteQuestion(library, origin, analysis),
    });
  });
  return true;
}

/** Small window where the user allows the site: a frame in a page cannot ask in Firefox. */
export async function openPermissionWindow(tabId: number | null, origin: string): Promise<void> {
  const query = new URLSearchParams({ origin, ...(tabId === null ? {} : { tab: `${tabId}` }) });
  const url = `${browser.runtime.getURL("/grant.html")}?${query}`;
  try {
    await browser.windows.create({ url, type: "popup", ...WINDOW });
  } catch {
    await browser.tabs.create({ url }); // No windows on some systems.
  }
}

async function follow(tabId: number | null, commands: Command[]): Promise<void> {
  await transact((transaction) => transaction.run(commands));
  await syncSites();
  if (tabId !== null) {
    await refreshPage(tabId, { force: true, siteAdded: true });
  }
}

export async function onSiteGranted(
  tabId: number | null,
  origin: string,
  granted: boolean,
): Promise<void> {
  // The browser decides, not the message.
  if (!granted || !(await isAllowed(origin))) {
    if (tabId !== null) {
      await transact(async (transaction) => {
        const tab = await transaction.tab(tabId);
        await transaction.setTab(tabId, { ...tab, toast: { kind: "siteDenied", origin } });
      });
    }
    return;
  }
  const { sites } = await transact((transaction) => transaction.library());
  const site = siteOfOrigin(sites, origin);
  const command: Command = site
    ? { type: "editSite", id: site.id, patch: { enabled: true } }
    : {
        type: "addSite",
        site: {
          id: crypto.randomUUID(),
          name: hostOf(origin).slice(0, 200),
          origins: [origin],
          enabled: true,
          measure: "pages",
          selectors: {},
        },
      };
  await follow(tabId, site?.enabled ? [] : [command]);
}

/** In Firefox the permission is only asked afterwards, and `site.granted` then follows the page. */
export async function onSiteMoved(
  tabId: number | null,
  origin: string,
  siteId: string,
): Promise<void> {
  const command: Command = { type: "addOrigin", id: siteId, origin };
  if (await isAllowed(origin)) {
    await follow(tabId, [command]);
  } else {
    await transact((transaction) => transaction.run([command]));
  }
}
