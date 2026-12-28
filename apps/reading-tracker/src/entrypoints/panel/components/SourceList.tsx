import { Button } from "@repo/ui/components/button";
import { PlayIcon, UnlinkIcon } from "lucide-react";
import { t } from "@/lib/i18n";
import type { Library, Source, Work } from "@/lib/model";
import { timeAgo } from "../lib/time";
import { usePanel } from "../lib/use-panel";
import { OpenButton } from "./OpenButton";

export function SourceList({ work, sites }: { work: Work; sites: Library["sites"] }) {
  const { actions } = usePanel();
  const names = new Map(sites.map((site) => [site.id, site.name]));

  const unlink = async (source: Source, name: string) => {
    const undo = await actions.run({
      type: "unlinkSource",
      id: work.id,
      siteId: source.siteId,
      key: source.key,
    });
    if (undo) {
      actions.notify(t("sheetSiteUnlinked", [name]), undo);
    }
  };

  return (
    <section>
      <h2 className="mb-1 font-semibold text-[13px]">{t("sheetSites")}</h2>
      {work.sources.length === 0 && (
        <p className="text-muted-foreground text-xs">{t("sheetNoSite")}</p>
      )}
      <ul>
        {work.sources
          .toSorted((a, b) => (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0))
          .map((source) => {
            const followed = names.get(source.siteId);
            const name = followed ?? new URL(source.url).host;
            const detail = followed
              ? source.lastReadAt !== null &&
                t("sheetSiteRead", [timeAgo(source.lastReadAt, Date.now())])
              : t("sheetSiteGone");
            return (
              <li
                key={`${source.siteId} ${source.key}`}
                className="flex min-h-11 items-center gap-1 border-b"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm">{name}</span>
                  {detail && <span className="text-muted-foreground text-xs">{detail}</span>}
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("sheetSiteUnlink", [name])}
                  title={t("sheetSiteUnlink", [name])}
                  onClick={() => void unlink(source, name)}
                >
                  <UnlinkIcon />
                </Button>
                <OpenButton
                  workId={work.id}
                  siteId={source.siteId}
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("sheetSiteOpen", [name])}
                  title={t("sheetSiteOpen", [name])}
                >
                  <PlayIcon />
                </OpenButton>
              </li>
            );
          })}
      </ul>
    </section>
  );
}
