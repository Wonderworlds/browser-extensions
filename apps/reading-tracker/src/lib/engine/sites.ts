import { browser } from "wxt/browser";
import { sitesOfAllLists } from "../lists";
import type { Library, Site } from "../model";
import { log } from "./log";
import { originOf, originPattern, siteOfOrigin } from "./origins";
import { PAGE_SCRIPT } from "./view";

/** Followed sites: permission, registration of the content script, open tabs. */

const SCRIPT_ID = "page";

export async function isAllowed(origin: string): Promise<boolean> {
  try {
    return await browser.permissions.contains({ origins: [originPattern(origin)] });
  } catch {
    return false;
  }
}

/** The site of an origin, when it is enabled and still allowed by the browser. */
export async function followedSite(library: Library, origin: string): Promise<Site | null> {
  const site = siteOfOrigin(library.sites, origin);
  return site?.enabled && (await isAllowed(origin)) ? site : null;
}

async function allowedOrigins(sites: readonly Site[]): Promise<string[]> {
  const origins = [
    ...new Set(sites.filter((site) => site.enabled).flatMap((site) => site.origins)),
  ];
  const allowed = await Promise.all(origins.map(isAllowed));
  return origins.filter((_, index) => allowed[index]);
}

async function registerScript(sites: readonly Site[]): Promise<void> {
  const matches = [...new Set((await allowedOrigins(sites)).map(originPattern))].sort();
  const [known] = await browser.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] });
  if (matches.length === 0) {
    if (known) {
      await browser.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
    }
    return;
  }
  const script = {
    id: SCRIPT_ID,
    js: [PAGE_SCRIPT],
    matches,
    runAt: "document_idle" as const,
    allFrames: false,
    persistAcrossSessions: true,
  };
  if (known) {
    if ([...(known.matches ?? [])].sort().join() !== matches.join()) {
      await browser.scripting.updateContentScripts([script]);
    }
    return;
  }
  await browser.scripting.registerContentScripts([script]);
}

let registering: Promise<void> = Promise.resolve();

/** Aligns the registered content script with the sites followed by any list. */
export function syncSites(): Promise<void> {
  registering = registering
    .then(async () => registerScript(await sitesOfAllLists()))
    .catch((error: unknown) => log.error("content script not registered", error));
  return registering;
}

/** Open tabs of these sites, with their exact origin (patterns ignore the port). */
export async function openTabsOf(sites: readonly Site[]): Promise<number[]> {
  const origins = await allowedOrigins(sites);
  if (origins.length === 0) {
    return [];
  }
  const tabs = await browser.tabs.query({ url: [...new Set(origins.map(originPattern))] });
  return tabs.flatMap(({ id, url }) => {
    const origin = originOf(url);
    return id !== undefined && origin && origins.includes(origin) ? [id] : [];
  });
}
