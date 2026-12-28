import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { browser } from "wxt/browser";
import { hostOf } from "@/entrypoints/toast/facts";
import { originPattern } from "@/lib/engine/origins";
import { t } from "@/lib/i18n";
import { sitesOfAllLists } from "@/lib/lists";
import type { Site } from "@/lib/model";
import { askPermission } from "@/lib/permission";
import { messaging } from "@/lib/protocol";
import { attempt, runCommand } from "./actions";
import { currentOrigin } from "./sites";

/** Followed sites that this browser has not allowed yet, for example after an import. */
export function useBlockedSites(sites: readonly Site[]): Site[] {
  const [blocked, setBlocked] = useState<ReadonlySet<string>>(new Set());
  const origins = sites.map(currentOrigin).join(" ");

  const refresh = useCallback(async () => {
    const all = origins.split(" ").filter(Boolean);
    const allowed = await Promise.all(
      all.map((origin) => browser.permissions.contains({ origins: [originPattern(origin)] })),
    );
    setBlocked(new Set(all.filter((_, index) => !allowed[index])));
  }, [origins]);

  useEffect(() => {
    const update = () => void refresh();
    update();
    browser.permissions.onAdded.addListener(update);
    browser.permissions.onRemoved.addListener(update);
    return () => {
      browser.permissions.onAdded.removeListener(update);
      browser.permissions.onRemoved.removeListener(update);
    };
  }, [refresh]);

  return sites.filter((site) => blocked.has(currentOrigin(site)));
}

/**
 * Asks the browser for these addresses, all in one prompt, then runs `onGranted`. Must be called
 * directly in the click. false when the user refuses.
 */
export async function allowOrigins(
  origins: readonly string[],
  onGranted: () => Promise<unknown>,
): Promise<boolean> {
  const granted = await attempt(() => askPermission(origins));
  if (!granted) {
    if (granted === false) {
      toast.error(t("toastDenied"), {
        description: t("toastDeniedText", origins.map(hostOf).join(", ")),
      });
    }
    return false;
  }
  const done = await attempt(async () => {
    await onGranted();
    return true;
  });
  return done ?? false;
}

/** Tells the background that sites are allowed: it follows them, and adds the unknown ones. */
export async function followOrigins(origins: readonly string[]): Promise<void> {
  for (const origin of origins) {
    await messaging.sendMessage("site.granted", { origin, granted: true });
  }
}

export const allowSites = (sites: readonly Site[]): Promise<boolean> => {
  const origins = sites.map(currentOrigin);
  return allowOrigins(origins, () => followOrigins(origins));
};

/** Gives back the permission of removed sites, unless another site or list needs it. */
export async function releaseSites(sites: readonly Site[]): Promise<void> {
  const patternsOf = (from: readonly Site[]) =>
    from.flatMap(({ origins }) => origins.map(originPattern));
  const kept = new Set(patternsOf(await sitesOfAllLists()));
  const origins = [...new Set(patternsOf(sites))].filter((pattern) => !kept.has(pattern));
  if (origins.length > 0) {
    await attempt(() => browser.permissions.remove({ origins }));
  }
}

export async function removeSite(site: Site): Promise<void> {
  if (await runCommand({ type: "removeSite", id: site.id }, t("optSiteRemoved", site.name))) {
    await releaseSites([site]);
  }
}
