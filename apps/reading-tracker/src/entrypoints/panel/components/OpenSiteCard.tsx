import { Button } from "@repo/ui/components/button";
import { GlobeIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import { hostOf } from "@/lib/engine/origins";
import { t } from "@/lib/i18n";
import type { Site } from "@/lib/model";
import type { TabState } from "@/lib/tab-state";
import { type OpenSite, useOpenSite } from "../lib/use-open-site";
import { usePanel } from "../lib/use-panel";

/** Panel displayed in the page: known from the tab. The toast may already be asking. */
function siteAround({ analysis, siteId, toast }: TabState): OpenSite {
  return analysis && siteId === null && toast === null
    ? { kind: "new", origin: analysis.origin }
    : { kind: "none" };
}

/** The open site is not followed yet: one button to add it, without leaving the panel. */
export function OpenSiteCard({ sites, tab }: { sites: readonly Site[]; tab: TabState }) {
  const { actions, framed, tabId } = usePanel();
  const [beside, refresh] = useOpenSite(framed ? null : tabId, sites);
  const site = framed ? siteAround(tab) : beside;
  const [busy, setBusy] = useState(false);
  if (site.kind === "none") {
    return null;
  }

  // The browser's prompt must be asked directly in the click: nothing is awaited before.
  const press = async () => {
    setBusy(true);
    await (site.kind === "new" ? actions.followSite(site.origin) : actions.allowAddresses());
    setBusy(false);
    refresh();
  };
  const host = site.kind === "new" ? hostOf(site.origin) : null;
  return (
    <section
      aria-label={t("panelSiteTitle")}
      className="flex flex-col gap-2.5 rounded-lg border p-3"
    >
      <div className="flex items-start gap-2.5">
        <GlobeIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="flex min-w-0 flex-col gap-1">
          <p className="break-words font-semibold text-sm">{host ?? t("panelSiteTitle")}</p>
          <p className="text-muted-foreground text-xs">
            {t(host === null ? "panelSiteHidden" : "panelSiteNew")}
          </p>
        </div>
      </div>
      <Button size="sm" disabled={busy} onClick={() => void press()}>
        {host !== null && <PlusIcon />}
        {t(host === null ? "panelSiteAllow" : "panelSiteFollow")}
      </Button>
    </section>
  );
}
