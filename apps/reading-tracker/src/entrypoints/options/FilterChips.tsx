import { Button } from "@repo/ui/components/button";
import { cn } from "@repo/ui/lib/utils";
import { XIcon } from "lucide-react";
import { groupLabel } from "@/components/work-text";
import { t } from "@/lib/i18n";
import type { Library } from "@/lib/model";
import { spanLabel } from "./FilterChoices";
import { type Filters, hasFilters, toggle } from "./library-view";

interface Chip {
  /** Column of the filter. */
  kind: string;
  label: string;
  excludes?: boolean;
  without: Partial<Filters>;
}

function chipsOf(filters: Filters, library: Library): Chip[] {
  const { groups, siteIds, tags, excluded, rating, unrated, favorites } = filters;
  const tagNames = new Map(library.tags.map((tag) => [tag.value, tag.label]));
  const tagName = (tag: string) => tagNames.get(tag) ?? tag;
  const siteNames = new Map(library.sites.map((site) => [site.id, site.name]));
  return [
    ...(favorites ? [{ kind: "", label: t("favorites"), without: { favorites: false } }] : []),
    ...groups.map((group) => ({
      kind: t("optColState"),
      label: groupLabel(group),
      without: { groups: toggle(groups, group) },
    })),
    ...(rating ? [{ kind: t("rating"), label: spanLabel(rating), without: { rating: null } }] : []),
    ...(unrated
      ? [{ kind: t("rating"), label: t("optRatingNone"), without: { unrated: false } }]
      : []),
    ...tags.map((tag) => ({
      kind: t("optColTags"),
      label: tagName(tag),
      without: { tags: toggle(tags, tag) },
    })),
    ...excluded.map((tag) => ({
      kind: t("optChipExcluded"),
      label: tagName(tag),
      excludes: true,
      without: { excluded: toggle(excluded, tag) },
    })),
    ...siteIds.map((site) => ({
      kind: t("optColSites"),
      label: siteNames.get(site) ?? site,
      without: { siteIds: toggle(siteIds, site) },
    })),
  ];
}

/** The filters in use, each one removable: their menus are closed. */
export function FilterChips({
  filters,
  library,
  onChange,
  onClear,
}: {
  filters: Filters;
  library: Library;
  onChange: (filters: Filters) => void;
  onClear: () => void;
}) {
  if (!hasFilters(filters)) {
    return null;
  }
  return (
    // biome-ignore lint/a11y/useSemanticElements: buttons, not the fields of a form
    <div role="group" aria-label={t("optFilters")} className="flex flex-wrap items-center gap-1.5">
      {chipsOf(filters, library).map(({ kind, label, excludes, without }) => (
        <Button
          key={`${kind} ${label}`}
          variant="outline"
          size="sm"
          className={cn("max-w-60 rounded-full font-normal", excludes && "border-destructive/60")}
          aria-label={t("optFilterRemove", `${kind} ${label}`.trim())}
          onClick={() => onChange({ ...filters, ...without })}
        >
          {kind && <span className="text-muted-foreground">{kind}</span>}
          <span className={cn("truncate", excludes && "line-through")}>{label}</span>
          <XIcon aria-hidden="true" />
        </Button>
      ))}
      <Button variant="ghost" size="sm" onClick={onClear}>
        {t("optClear")}
      </Button>
    </div>
  );
}
