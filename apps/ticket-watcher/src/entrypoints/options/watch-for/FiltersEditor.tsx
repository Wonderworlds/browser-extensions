import { Button } from "@repo/ui/components/button";
import { Input } from "@repo/ui/components/input";
import { Label } from "@repo/ui/components/label";
import { PlusIcon, XIcon } from "lucide-react";
import { useId, useState } from "react";
import { t } from "@/lib/i18n";
import type { Filters } from "@/lib/model";
import { locale } from "@/lib/ui";

/** Monday first; 0 is Sunday as in Date.getDay(). */
const WEEK = [1, 2, 3, 4, 5, 6, 0] as const;
/** 2024-01-07 was a Sunday: + n days gives weekday n. */
const weekdayName = (day: number, style: "narrow" | "long") =>
  new Intl.DateTimeFormat(locale(), { weekday: style }).format(new Date(2024, 0, 7 + day));

/** Day, hour and date filters for dated elements, kept visual and simple. */
export function FiltersEditor({
  filters,
  onChange,
}: {
  filters: Filters;
  onChange: (filters: Filters) => void;
}) {
  const ids = useId();
  const [range, setRange] = useState({ from: "", to: "" });
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) =>
    onChange({ ...filters, [key]: value });

  const toggleDay = (day: number) =>
    set(
      "weekdays",
      filters.weekdays.includes(day)
        ? filters.weekdays.filter((value) => value !== day)
        : [...filters.weekdays, day].sort(),
    );

  const addRange = () => {
    const from = range.from;
    const to = range.to || range.from;
    if (!from) {
      return;
    }
    set("excluded", [...filters.excluded, from <= to ? { from, to } : { from: to, to: from }]);
    setRange({ from: "", to: "" });
  };

  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5">
        <span className="font-medium text-sm">{t("filtersDays")}</span>
        <div className="flex flex-wrap gap-1.5">
          {WEEK.map((day) => {
            const on = filters.weekdays.includes(day);
            return (
              <Button
                key={day}
                type="button"
                size="sm"
                variant={on ? "default" : "outline"}
                aria-pressed={on}
                aria-label={weekdayName(day, "long")}
                title={weekdayName(day, "long")}
                className="w-9 px-0"
                onClick={() => toggleDay(day)}
              >
                {weekdayName(day, "narrow")}
              </Button>
            );
          })}
        </div>
        <p className="text-muted-foreground text-xs">{t("filtersAnyDay")}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor={`${ids}-from`} className="font-medium text-sm">
          {t("filtersHours")}
        </Label>
        <Input
          id={`${ids}-from`}
          type="time"
          className="w-28"
          value={filters.timeFrom ?? ""}
          onChange={(event) => set("timeFrom", event.target.value || null)}
        />
        <span className="text-muted-foreground text-sm">{t("filtersAnd")}</span>
        <Input
          aria-label={t("filtersAnd")}
          type="time"
          className="w-28"
          value={filters.timeTo ?? ""}
          onChange={(event) => set("timeTo", event.target.value || null)}
        />
      </div>

      <div className="grid gap-1.5">
        <span className="font-medium text-sm">{t("filtersExclude")}</span>
        {filters.excluded.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {filters.excluded.map((excluded, index) => (
              <li
                key={`${excluded.from}-${excluded.to}`}
                className="flex items-center gap-1 rounded-md border py-0.5 ps-2 pe-0.5 text-sm"
              >
                {excluded.from === excluded.to
                  ? excluded.from
                  : `${excluded.from} → ${excluded.to}`}
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-6"
                  aria-label={t("filtersRemove")}
                  onClick={() =>
                    set(
                      "excluded",
                      filters.excluded.filter((_, other) => other !== index),
                    )
                  }
                >
                  <XIcon />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground text-sm">{t("filtersFrom")}</span>
          <Input
            aria-label={t("filtersFrom")}
            type="date"
            className="w-40"
            value={range.from}
            onChange={(event) => setRange({ ...range, from: event.target.value })}
          />
          <span className="text-muted-foreground text-sm">{t("filtersTo")}</span>
          <Input
            aria-label={t("filtersTo")}
            type="date"
            className="w-40"
            value={range.to}
            min={range.from || undefined}
            onChange={(event) => setRange({ ...range, to: event.target.value })}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!range.from}
            onClick={addRange}
          >
            <PlusIcon />
            {t("filtersAdd")}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor={`${ids}-lead`} className="font-medium text-sm">
          {t("filtersLead")}
        </Label>
        <Input
          id={`${ids}-lead`}
          type="number"
          inputMode="numeric"
          min={0}
          max={720}
          className="w-24"
          value={filters.minLeadMinutes / 60}
          onChange={(event) =>
            set("minLeadMinutes", Math.max(0, Math.round(Number(event.target.value) * 60) || 0))
          }
        />
      </div>
    </div>
  );
}
