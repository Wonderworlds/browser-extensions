import { Button } from "@repo/ui/components/button";
import { Input } from "@repo/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/select";
import { SearchIcon } from "lucide-react";
import { FavoritesFilter } from "@/components/FavoriteButton";
import { STATE_KEYS } from "@/components/work-text";
import { t } from "@/lib/i18n";
import type { Site } from "@/lib/model";
import type { Group } from "@/lib/progress";
import {
  ALL,
  type countTags,
  type Filters,
  GROUP_ORDER,
  hasFilters,
  isGroup,
  NO_TAG,
  toggleTag,
} from "./library-view";

export const groupLabel = (group: Group): string =>
  t(group === "upToDate" ? "stateUpToDate" : STATE_KEYS[group]);

export function LibraryFilters({
  title,
  filters,
  sites,
  tags,
  onChange,
  onClear,
  onManageTags,
}: {
  title: string;
  filters: Filters;
  sites: readonly Site[];
  tags: ReturnType<typeof countTags>;
  onChange: (filters: Filters) => void;
  onClear: () => void;
  onManageTags: () => void;
}) {
  const chips = [
    ...tags.tags,
    ...(tags.untagged > 0 && tags.tags.length > 0
      ? [{ value: NO_TAG, label: t("optNoTag"), count: tags.untagged }]
      : []),
  ];
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h1 aria-live="polite" className="mr-3 font-semibold text-xl">
          {title}
        </h1>
        <div className="relative w-full sm:w-72">
          <SearchIcon
            aria-hidden="true"
            className="absolute top-2.5 left-3 size-4 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label={t("optSearch")}
            placeholder={t("optSearchHint")}
            className="pl-9 text-sm"
            value={filters.query}
            onChange={(event) => onChange({ ...filters, query: event.target.value })}
          />
        </div>
        <Select
          value={filters.group}
          onValueChange={(value) => onChange({ ...filters, group: isGroup(value) ? value : ALL })}
        >
          <SelectTrigger aria-label={t("optByState")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t("optAllStates")}</SelectItem>
            {GROUP_ORDER.map((group) => (
              <SelectItem key={group} value={group}>
                {groupLabel(group)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filters.siteId} onValueChange={(siteId) => onChange({ ...filters, siteId })}>
          <SelectTrigger aria-label={t("optBySite")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t("optAllSites")}</SelectItem>
            {sites.map((site) => (
              <SelectItem key={site.id} value={site.id}>
                {site.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FavoritesFilter
          on={filters.favorites}
          onChange={(favorites) => onChange({ ...filters, favorites })}
        />
        <Button variant="outline" className="ml-auto" onClick={onManageTags}>
          {t("optManageTags")}
        </Button>
      </div>
      <div className="flex min-h-8 flex-wrap items-center gap-1.5">
        {/* biome-ignore lint/a11y/useSemanticElements: buttons, not the fields of a form */}
        <div role="group" aria-label={t("optByTag")} className="contents">
          {chips.map(({ value, label, count }) => {
            const on = filters.tags.includes(value);
            return (
              <Button
                key={value}
                variant={on ? "default" : "outline"}
                size="sm"
                className="max-w-60 rounded-full"
                aria-pressed={on}
                onClick={() => onChange({ ...filters, tags: toggleTag(filters.tags, value) })}
              >
                <span className="truncate">{label}</span> {count}
              </Button>
            );
          })}
        </div>
        {hasFilters(filters) && (
          <Button variant="ghost" size="sm" onClick={onClear}>
            {t("optClear")}
          </Button>
        )}
      </div>
    </>
  );
}
