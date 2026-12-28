import { Button } from "@repo/ui/components/button";
import { Progress } from "@repo/ui/components/progress";
import { useMemo } from "react";
import { SiteTagList } from "@/components/SiteTagList";
import type { SiteTagChoice } from "@/components/use-site-tags";
import { t } from "@/lib/i18n";
import { keptTags } from "@/lib/tag-match";
import type { TagScan } from "../lib/use-tag-scan";

/** Second step of an import: the tags of all the works, chosen once. */
export function ImportTags({
  scan,
  choice,
  onStop,
}: {
  scan: TagScan;
  choice: SiteTagChoice;
  onStop: () => void;
}) {
  const { labels, done, total, running } = scan;
  const { found } = choice;
  const counts = useMemo(() => {
    const every = new Set(found.map((tag) => tag.value));
    const all = [...labels.values()].flatMap((own) => keptTags(own, found, every));
    return new Map(
      [...Map.groupBy(all, (tag) => tag.value)].map(([value, tags]) => [value, tags.length]),
    );
  }, [labels, found]);

  if (running) {
    return (
      <div className="flex flex-col items-start gap-2.5">
        <p role="status" className="text-sm">
          {t("importTagsReading", [String(done), String(total)])}
        </p>
        <Progress aria-hidden="true" value={(done / total) * 100} />
        <p className="text-muted-foreground text-xs">{t("importTagsKeepOpen")}</p>
        <Button size="sm" variant="outline" onClick={onStop}>
          {t("importTagsStop")}
        </Button>
      </div>
    );
  }
  return (
    <>
      <p role="status" className="text-muted-foreground text-sm">
        {found.length === 0
          ? t("importTagsEmpty")
          : t("importTagsFound", [String(labels.size), String(total)])}
      </p>
      <SiteTagList choice={choice} countOf={(tag) => counts.get(tag.value) ?? 0} />
    </>
  );
}
