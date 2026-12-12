import { Checkbox } from "@repo/ui/components/checkbox";
import { Input } from "@repo/ui/components/input";
import { Label } from "@repo/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/select";
import { useId } from "react";
import { t } from "@/lib/i18n";
import type { PageDraft } from "@/lib/watcher-draft";

/** Inputs of a page condition: text (and count) or CSS selector, depending on its kind. */
export function PageFields({
  page,
  onChange,
  expert,
}: {
  page: PageDraft;
  onChange: (page: PageDraft) => void;
  expert: boolean;
}) {
  const ids = useId();
  const set = <K extends keyof PageDraft>(key: K, value: PageDraft[K]) =>
    onChange({ ...page, [key]: value });

  if (page.kind.startsWith("selector")) {
    return (
      <div className="grid gap-1.5">
        <Label htmlFor={`${ids}-selector`}>{t("field_selector")}</Label>
        <Input
          id={`${ids}-selector`}
          value={page.selector}
          maxLength={300}
          placeholder="#offers button.buy"
          className="font-mono"
          onChange={(event) => set("selector", event.target.value)}
        />
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor={`${ids}-text`}>{t("field_text")}</Label>
        <Input
          id={`${ids}-text`}
          value={page.text}
          maxLength={200}
          placeholder={t("textPlaceholder")}
          className={page.regex ? "font-mono" : undefined}
          onChange={(event) => set("text", event.target.value)}
        />
        <p className="text-muted-foreground text-xs">{t("textHelp")}</p>
      </div>
      {expert && page.kind !== "count-at-least" && (
        <div className="flex items-center gap-2">
          <Checkbox
            id={`${ids}-regex`}
            checked={page.regex}
            onCheckedChange={(checked) => set("regex", checked === true)}
          />
          <Label htmlFor={`${ids}-regex`} className="font-normal">
            {t("field_regex")}
          </Label>
        </div>
      )}
      {page.kind === "count-at-least" && (
        <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
          <div className="grid gap-1.5">
            <Label htmlFor={`${ids}-count`}>{t("field_count")}</Label>
            <Select
              value={page.count}
              onValueChange={(value: PageDraft["count"]) => set("count", value)}
            >
              <SelectTrigger id={`${ids}-count`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="number">{t("count_number")}</SelectItem>
                <SelectItem value="occurrences">{t("count_occurrences")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${ids}-min`}>{t("field_min")}</Label>
            <Input
              id={`${ids}-min`}
              type="number"
              inputMode="numeric"
              min={1}
              value={page.min}
              onChange={(event) => set("min", event.target.value)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
