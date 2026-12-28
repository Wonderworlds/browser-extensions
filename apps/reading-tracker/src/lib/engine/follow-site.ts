import { browser } from "wxt/browser";
import type { Command } from "../commands";
import type { Library } from "../model";
import { knownType } from "../work-types";
import { hostOf, originOf, siteOfOrigin } from "./origins";
import { siteQuestion } from "./questions";
import { isAllowed, syncSites } from "./sites";
import { type Scope, transact } from "./store";
import { ensureContent, readPage } from "./view";
import { refreshPage } from "./visits";

/** Flow 1: follow a site, with the permission of the browser. */

const WINDOW = { width: 420, height: 300 };

/** Asks "add this site?" in a page that the user has just designated (activeTab). */
export async function askSite(tabId: number, origin: string, withPanel: boolean): Promise<boolean> {
  const state = await transact(tabId, (transaction) => transaction.tab(tabId));
  const analysis = await readPage(tabId, state);
  if (!analysis && !(await ensureContent(tabId, state))) {
    return false;
  }
  await transact(tabId, async (transaction) => {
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

interface SiteChoice {
  /** The origin is the new address of this site. */
  siteId?: string | undefined;
  /** Type of the works added from the site; undefined: not asked. */
  typeId?: string | null | undefined;
}

/** Small window where the user allows the site: a frame in a page cannot ask in Firefox. */
export async function openPermissionWindow(
  tabId: number | null,
  origin: string,
  { siteId, typeId }: SiteChoice = {},
): Promise<void> {
  const query = new URLSearchParams({
    origin,
    ...(tabId === null ? {} : { tab: `${tabId}` }),
    ...(siteId === undefined ? {} : { site: siteId }),
    ...(typeId === undefined ? {} : { type: typeId ?? "" }),
  });
  const url = `${browser.runtime.getURL("/grant.html")}?${query}`;
  try {
    await browser.windows.create({ url, type: "popup", ...WINDOW });
  } catch {
    await browser.tabs.create({ url }); // No windows on some systems.
  }
}

async function follow(scope: Scope, tabId: number | null, commands: Command[]): Promise<void> {
  await transact(scope, (transaction) => transaction.run(commands));
  await syncSites();
  if (tabId !== null) {
    await refreshPage(tabId, { force: true, siteAdded: true });
  }
}

/** Id that the works still have for a site removed earlier: added again, it finds them. */
function removedSiteId({ works, sites }: Library, origin: string): string | undefined {
  return Object.values(works)
    .flatMap((work) => work.sources)
    .find(
      ({ url, siteId }) => originOf(url) === origin && !sites.some((site) => site.id === siteId),
    )?.siteId;
}

/** `scope`: list that follows the site. `tabId`: tab whose page is read again, if any. */
export async function onSiteGranted(
  scope: Scope,
  tabId: number | null,
  origin: string,
  granted: boolean,
  { siteId, typeId }: SiteChoice = {},
): Promise<void> {
  // The browser decides, not the message.
  if (!granted || !(await isAllowed(origin))) {
    if (tabId !== null) {
      await transact(tabId, async (transaction) => {
        const tab = await transaction.tab(tabId);
        const toast = { kind: "siteDenied" as const, origin, ...(typeId ? { typeId } : {}) };
        await transaction.setTab(tabId, { ...tab, toast });
      });
    }
    return;
  }
  if (siteId !== undefined) {
    await onSiteMoved(scope, tabId, origin, siteId);
    return;
  }
  const library = await transact(scope, (transaction) => transaction.library());
  const { sites } = library;
  const site = siteOfOrigin(sites, origin);
  const given = typeId === undefined ? {} : { typeId: knownType(library.types, typeId) };
  const command: Command = site
    ? { type: "editSite", id: site.id, patch: { enabled: true, ...given } }
    : {
        type: "addSite",
        site: {
          id: removedSiteId(library, origin) ?? crypto.randomUUID(),
          name: hostOf(origin).slice(0, 200),
          origins: [origin],
          enabled: true,
          measure: "pages",
          typeId: null,
          ...given,
          selectors: {},
        },
      };
  await follow(scope, tabId, site?.enabled ? [] : [command]);
}

/** The site has a new address, already allowed by the browser. */
export async function onSiteMoved(
  scope: Scope,
  tabId: number | null,
  origin: string,
  siteId: string,
): Promise<void> {
  // Refused, it must not become the address where the site is opened.
  if (await isAllowed(origin)) {
    await follow(scope, tabId, [{ type: "addOrigin", id: siteId, origin }]);
  }
}
