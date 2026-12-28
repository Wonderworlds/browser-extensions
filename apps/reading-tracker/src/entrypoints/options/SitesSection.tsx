import { Button } from "@repo/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/select";
import { Switch } from "@repo/ui/components/switch";
import { useId, useMemo, useState } from "react";
import { hostOf } from "@/entrypoints/toast/facts";
import { plural, t } from "@/lib/i18n";
import type { Library, Site } from "@/lib/model";
import { messaging } from "@/lib/protocol";
import { typeName } from "@/lib/work-types";
import { AddressForm } from "./AddressForm";
import { announce, runCommand } from "./actions";
import { BlockedSites } from "./BlockedSites";
import { useOpenList } from "./list-context";
import { Box, Section } from "./Section";
import { SiteType } from "./SiteType";
import { currentOrigin } from "./sites";
import { allowOrigins, allowSites, followOrigins, removeSite } from "./use-permissions";

function countBySite(library: Library): Map<string, number> {
  const counts = new Map<string, number>();
  for (const work of Object.values(library.works)) {
    for (const siteId of new Set(work.sources.map((source) => source.siteId))) {
      counts.set(siteId, (counts.get(siteId) ?? 0) + 1);
    }
  }
  return counts;
}

export function SitesSection({ library, blocked }: { library: Library; blocked: readonly Site[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const counts = useMemo(() => countBySite(library), [library]);
  const { sites } = library;
  const { name: list } = useOpenList();

  const add = async (origin: string): Promise<boolean> => {
    const added = await allowOrigins([origin], () => followOrigins([origin]));
    if (added) {
      announce(t("optSiteAdded", hostOf(origin)), null);
    }
    return added;
  };
  return (
    <Section title={list ? t("optSitesOf", list) : t("optSites")} count={sites.length}>
      <AddressForm label={t("optAddSite")} action={t("toastAdd")} sites={sites} onSubmit={add} />
      <BlockedSites sites={blocked} list={false} />
      {sites.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("optNoSites")}</p>
      ) : (
        <Box>
          {sites.map((site) => (
            <SiteRow
              key={site.id}
              site={site}
              library={library}
              works={counts.get(site.id) ?? 0}
              blocked={blocked.includes(site)}
              open={open === site.id}
              onToggle={() => setOpen(open === site.id ? null : site.id)}
            />
          ))}
        </Box>
      )}
    </Section>
  );
}

function siteInfo(site: Site, works: number, blocked: boolean, type: string | null): string {
  const count = String(works);
  return [
    works === 0
      ? t("optWorksNone")
      : plural(works, t("optWorksOne", count), t("optWorksMany", count)),
    ...(type === null ? [] : [type]),
    ...(site.enabled ? [] : [t("optSitePaused")]),
    ...(blocked ? [t("optSiteBlocked")] : []),
  ].join(" · ");
}

function SiteRow({
  site,
  library,
  works,
  blocked,
  open,
  onToggle,
}: {
  site: Site;
  library: Library;
  works: number;
  blocked: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const detailsId = useId();
  const { id, name } = site;
  return (
    <div>
      <div className="flex items-center gap-3 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="break-words font-medium text-sm">{name}</p>
          <p className="text-muted-foreground text-xs">
            {siteInfo(site, works, blocked, typeName(library.types, site.typeId))}
          </p>
        </div>
        {blocked && (
          <Button
            size="sm"
            variant="outline"
            aria-label={t("optAllowSite", name)}
            onClick={() => void allowSites([site])}
          >
            {t("optAllow")}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={open}
          aria-controls={detailsId}
          aria-label={open ? t("optHideOf", name) : t("optDetailsOf", name)}
          onClick={onToggle}
        >
          {open ? t("optHide") : t("optDetails")}
        </Button>
        <Switch
          aria-label={t("optTrackOn", name)}
          checked={site.enabled}
          onCheckedChange={(enabled) =>
            void runCommand({ type: "editSite", id, patch: { enabled } })
          }
        />
      </div>
      <div id={detailsId} hidden={!open}>
        {open && <SiteDetails site={site} library={library} />}
      </div>
    </div>
  );
}

function SiteDetails({ site, library }: { site: Site; library: Library }) {
  const [adding, setAdding] = useState(false);
  const { id, name } = site;

  const addAddress = async (origin: string): Promise<boolean> => {
    const linked = await allowOrigins([origin], () =>
      messaging.sendMessage("site.moved", { origin, siteId: id }),
    );
    if (linked) {
      setAdding(false);
      announce(t("optLinked", [hostOf(origin), name]), null);
    }
    return linked;
  };
  return (
    <div className="flex flex-col gap-4 bg-muted/40 px-4 pt-2 pb-4">
      <div className="flex flex-col gap-2">
        <h3 className="font-medium text-[13px]">{t("optAddresses")}</h3>
        <ul className="text-sm">
          {site.origins.toReversed().map((origin) => (
            <li key={origin}>
              {origin}
              {origin === currentOrigin(site) && site.origins.length > 1 && (
                <span className="text-muted-foreground text-xs"> · {t("optCurrentAddress")}</span>
              )}
            </li>
          ))}
        </ul>
        {adding ? (
          <AddressForm
            label={t("optNewAddress", name)}
            action={t("optLink")}
            sites={library.sites}
            onSubmit={addAddress}
          />
        ) : (
          <Button
            size="sm"
            variant="outline"
            className="self-start"
            onClick={() => setAdding(true)}
          >
            {t("optAddAddress")}
          </Button>
        )}
      </div>
      <SiteType site={site} library={library} />
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex-1 font-medium text-[13px]">{t("optMeasure")}</span>
        <Select
          value={site.measure}
          onValueChange={(value) =>
            void runCommand({
              type: "editSite",
              id,
              patch: { measure: value === "chapter" ? "chapter" : "pages" },
            })
          }
        >
          <SelectTrigger size="sm" aria-label={t("optMeasureOf", name)}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="pages">{t("optMeasurePages")}</SelectItem>
            <SelectItem value="chapter">{t("optMeasureChapter")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <p className="flex-1 text-muted-foreground text-xs">{t("optKept")}</p>
        <Button
          size="sm"
          variant="ghost"
          className="text-destructive hover:text-destructive"
          onClick={() => void removeSite(site)}
        >
          {t("optRemoveSite")}
        </Button>
      </div>
    </div>
  );
}
