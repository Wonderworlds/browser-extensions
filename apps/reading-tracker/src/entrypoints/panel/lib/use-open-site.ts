import { useCallback, useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { isScriptable, originOf, originPattern, siteOfOrigin } from "@/lib/engine/origins";
import type { Site } from "@/lib/model";

/**
 * Site of the tab next to the browser's own panel:
 * - `unknown`: the browser hides the address until the user allows it (`tabs` permission);
 * - `new`: it can be followed;
 * - `none`: already followed, or not a web page.
 */
export type OpenSite = { kind: "none" } | { kind: "unknown" } | { kind: "new"; origin: string };

const NONE: OpenSite = { kind: "none" };

export async function openSite(tabId: number, sites: readonly Site[]): Promise<OpenSite> {
  const { url } = await browser.tabs.get(tabId);
  if (url === undefined) {
    const allowed = await browser.permissions.contains({ permissions: ["tabs"] });
    return allowed ? NONE : { kind: "unknown" };
  }
  const origin = originOf(url);
  if (origin === null || !isScriptable(url)) {
    return NONE;
  }
  const followed =
    siteOfOrigin(sites, origin)?.enabled === true &&
    (await browser.permissions.contains({ origins: [originPattern(origin)] }));
  return followed ? NONE : { kind: "new", origin };
}

/** `tabId` null: nothing to say (a panel displayed in the page only exists on a known site). */
export function useOpenSite(
  tabId: number | null,
  sites: readonly Site[],
): [site: OpenSite, refresh: () => void] {
  const [site, setSite] = useState<OpenSite>(NONE);
  const [turn, setTurn] = useState(0);
  const refresh = useCallback(() => setTurn((last) => last + 1), []);

  useEffect(() => {
    if (tabId === null) {
      return;
    }
    const onUpdated = (id: number) => {
      if (id === tabId) {
        refresh();
      }
    };
    browser.tabs.onUpdated.addListener(onUpdated);
    browser.permissions.onAdded.addListener(refresh);
    browser.permissions.onRemoved.addListener(refresh);
    return () => {
      browser.tabs.onUpdated.removeListener(onUpdated);
      browser.permissions.onAdded.removeListener(refresh);
      browser.permissions.onRemoved.removeListener(refresh);
    };
  }, [tabId, refresh]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `turn` asks for a new reading
  useEffect(() => {
    let stale = false;
    const read = tabId === null ? Promise.resolve(NONE) : openSite(tabId, sites);
    read
      .catch(() => NONE) // The tab was closed.
      .then((next) => {
        if (!stale) {
          setSite(next);
        }
      });
    return () => {
      stale = true;
    };
  }, [tabId, sites, turn]);

  return [site, refresh];
}
