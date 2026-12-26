import { Button } from "@repo/ui/components/button";
import { cn } from "@repo/ui/lib/utils";
import { CheckIcon, PlusIcon } from "lucide-react";
import { useId } from "react";
import { t } from "@/lib/i18n";
import type { SiteTag } from "@/lib/tag-match";
import type { SiteTagChoice } from "./use-site-tags";

/** Tags of the site, to keep or not: the user's own ones first, then the new ones. */
export function SiteTagList({
  choice: { found, picked, toggle, setAll },
  loading = false,
  countOf,
  className,
}: {
  choice: SiteTagChoice;
  loading?: boolean;
  /** Number of works that have the tag, in an import. */
  countOf?: (tag: SiteTag) => number;
  className?: string;
}) {
  const id = useId();
  if (loading) {
    return (
      <p role="status" className="text-muted-foreground text-xs">
        {t("tagsLoading")}
      </p>
    );
  }
  if (found.length === 0) {
    return null;
  }
  const all = picked.size === found.length;
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <h3 id={id} className="font-medium text-[13px]">
          {t("tagsFound")}
        </h3>
        <Button
          type="button"
          variant="link"
          className="h-auto p-0 text-xs underline"
          onClick={() => setAll(!all)}
        >
          {t(all ? "tagsNone" : "tagsAll")}
        </Button>
      </div>
      <ul className={cn("flex flex-wrap gap-1.5 overflow-y-auto p-0.5", className)}>
        {found.map((tag) => (
          <li key={tag.value} className="min-w-0">
            <TagChip
              tag={tag}
              picked={picked.has(tag.value)}
              count={countOf?.(tag) ?? null}
              onClick={() => toggle(tag.value)}
            />
          </li>
        ))}
      </ul>
      {found.some((tag) => !tag.known) && (
        <p className="text-muted-foreground text-xs">{t("tagsNewHelp")}</p>
      )}
    </section>
  );
}

function TagChip({
  tag,
  picked,
  count,
  onClick,
}: {
  tag: SiteTag;
  picked: boolean;
  count: number | null;
  onClick: () => void;
}) {
  const Icon = picked ? CheckIcon : PlusIcon;
  const names = tag.names.join(", ");
  return (
    <Button
      type="button"
      size="sm"
      variant={picked ? "secondary" : "outline"}
      aria-pressed={picked}
      title={names ? t("tagsSiteName", names) : undefined}
      className={cn(
        "h-7 max-w-full gap-1 rounded-full px-2.5 font-normal text-xs",
        !picked && "border-dashed text-muted-foreground",
      )}
      onClick={onClick}
    >
      <Icon aria-hidden="true" className="size-3" />
      <span className="truncate">{tag.label}</span>
      {count !== null && <span className="text-muted-foreground">{count}</span>}
    </Button>
  );
}
