import { Button } from "@repo/ui/components/button";
import { LockIcon } from "lucide-react";
import { plural, t } from "@/lib/i18n";
import type { Site } from "@/lib/model";
import { currentHost } from "./sites";
import { allowSites } from "./use-permissions";

/** Sites to allow in this browser, typically after an import. One prompt can allow them all. */
export function BlockedSites({
  sites,
  list = true,
}: {
  sites: readonly Site[];
  /** false when the sites are already listed next to it. */
  list?: boolean;
}) {
  if (sites.length === 0) {
    return null;
  }
  const count = String(sites.length);
  return (
    <div role="status" className="flex flex-col gap-3 rounded-lg border border-warning/50 p-4">
      <div className="flex gap-3">
        <LockIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
        <div>
          <p className="font-medium text-sm">
            {plural(sites.length, t("optToAllowOne", count), t("optToAllowMany", count))}
          </p>
          <p className="text-xs leading-relaxed">{t("optToAllowText")}</p>
        </div>
      </div>
      {list && (
        <ul className="flex flex-col gap-1.5 pl-7">
          {sites.map((site) => (
            <li key={site.id} className="flex items-center gap-3 text-sm">
              <span className="min-w-0 flex-1 break-words">
                {site.name}
                {/* The name may come from a file: the address is what will be allowed. */}
                {currentHost(site) !== site.name && (
                  <span className="block text-muted-foreground text-xs">{currentHost(site)}</span>
                )}
              </span>
              <Button
                size="sm"
                variant="outline"
                aria-label={t("optAllowSite", site.name)}
                onClick={() => void allowSites([site])}
              >
                {t("optAllow")}
              </Button>
            </li>
          ))}
        </ul>
      )}

      {(sites.length > 1 || !list) && (
        <Button size="sm" className="ml-7 self-start" onClick={() => void allowSites(sites)}>
          {sites.length > 1 ? t("optAllowAll") : t("optAllow")}
        </Button>
      )}
    </div>
  );
}
