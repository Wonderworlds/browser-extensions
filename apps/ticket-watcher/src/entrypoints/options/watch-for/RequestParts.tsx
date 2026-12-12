import { useStorageItem } from "@repo/extension-kit/react";
import { Button } from "@repo/ui/components/button";
import { Input } from "@repo/ui/components/input";
import { Label } from "@repo/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/select";
import { Switch } from "@repo/ui/components/switch";
import { Textarea } from "@repo/ui/components/textarea";
import { SearchIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { t } from "@/lib/i18n";
import { errorLabel, itemConditionLabel } from "@/lib/labels";
import { ITEM_CONDITION_KINDS, type ItemConditionKind, type RollingParam } from "@/lib/model";
import { messaging } from "@/lib/protocol";
import { parseCurl, suggestRolling } from "@/lib/requests";
import { requestCandidates } from "@/lib/storage";
import type { RequestDraft } from "@/lib/watcher-draft";

const NONE = "__none__";

export const messageOf = (error: unknown) =>
  errorLabel(error instanceof Error ? error.message : String(error));

/** "/projects/libasm/slots.json?team_id=…" — enough to recognize a request in a list. */
function shortUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return url;
  }
}

/** Select of the requests seen on the site, a "find" button and a cURL import. */
export function RequestPicker({
  watcherId,
  origin,
  url,
  onPick,
}: {
  watcherId: string;
  origin: string;
  url: string;
  onPick: (url: string) => void;
}) {
  const ids = useId();
  const [all] = useStorageItem(requestCandidates);
  const [curl, setCurl] = useState("");
  const [finding, setFinding] = useState(false);
  const urls = (all[origin] ?? []).map((candidate) => candidate.url);
  const options = url && !urls.includes(url) ? [url, ...urls] : urls;

  const find = async () => {
    setFinding(true);
    try {
      const found = await messaging.sendMessage("discoverRequests", { id: watcherId });
      toast(found.length > 0 ? t("requestFound", [String(found.length)]) : t("requestNone"));
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setFinding(false);
    }
  };

  const applyCurl = () => {
    const parsed = parseCurl(curl);
    if (!parsed.ok) {
      toast.error(errorLabel(parsed.error));
      return;
    }
    if (new URL(parsed.url).origin !== origin) {
      toast.error(errorLabel("crossOrigin"));
      return;
    }
    setCurl(""); // Never keep the pasted command: it may hold cookies and tokens.
    onPick(parsed.url);
  };

  return (
    <>
      <div className="grid grid-cols-1 gap-1.5">
        <Label htmlFor={`${ids}-request`}>{t("field_request")}</Label>
        <div className="flex gap-2">
          <Select value={url || undefined} onValueChange={onPick}>
            <SelectTrigger id={`${ids}-request`} className="min-w-0 flex-1 font-mono text-xs">
              <SelectValue placeholder={t("requestPlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              {options.map((option) => (
                <SelectItem key={option} value={option} className="font-mono text-xs">
                  {shortUrl(option)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button type="button" variant="outline" disabled={finding} onClick={() => void find()}>
            <SearchIcon />
            {t("requestFind")}
          </Button>
        </div>
        <p className="text-muted-foreground text-xs">{t("requestFindHelp")}</p>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor={`${ids}-curl`}>{t("requestCurl")}</Label>
        <div className="flex items-start gap-2">
          <Textarea
            id={`${ids}-curl`}
            rows={2}
            value={curl}
            placeholder="curl 'https://…'"
            className="min-h-0 flex-1 font-mono text-xs"
            onChange={(event) => setCurl(event.target.value)}
          />
          <Button type="button" variant="outline" disabled={!curl.trim()} onClick={applyCurl}>
            {t("requestCurlUse")}
          </Button>
        </div>
        <p className="text-muted-foreground text-xs">{t("requestCurlHelp")}</p>
      </div>
    </>
  );
}

/** Date parameters of the URL, each switchable to "today + N days". */
export function RollingDates({
  url,
  rolling,
  onChange,
}: {
  url: string;
  rolling: readonly RollingParam[];
  onChange: (rolling: RollingParam[]) => void;
}) {
  const ids = useId();
  const dated = suggestRolling(url);
  if (dated.length === 0) {
    return null;
  }
  const setParam = (param: string, offsetDays: number | null) => {
    const others = rolling.filter((item) => item.param !== param);
    onChange(offsetDays === null ? others : [...others, { param, offsetDays }]);
  };
  return (
    <div className="grid gap-2 rounded-md bg-muted/50 p-3">
      <span className="font-medium text-sm">{t("rollingTitle")}</span>
      {dated.map((suggested) => {
        const active = rolling.find((item) => item.param === suggested.param);
        const id = `${ids}-${suggested.param}`;
        return (
          <div key={suggested.param} className="flex flex-wrap items-center gap-2 text-sm">
            <Switch
              id={id}
              checked={active !== undefined}
              onCheckedChange={(on) => setParam(suggested.param, on ? suggested.offsetDays : null)}
            />
            <Label htmlFor={id} className="font-mono">
              {suggested.param}
            </Label>
            {active && (
              <>
                <span className="text-muted-foreground">=</span>
                <Input
                  aria-label={t("rollingDays")}
                  type="number"
                  className="h-8 w-20"
                  value={active.offsetDays}
                  onChange={(event) =>
                    setParam(suggested.param, Math.round(Number(event.target.value)) || 0)
                  }
                />
                <span className="text-muted-foreground">{t("rollingDays")}</span>
              </>
            )}
          </div>
        );
      })}
      <p className="text-muted-foreground text-xs">{t("rollingHelp")}</p>
    </div>
  );
}

/** Select of a JSON field with a "none" choice; free text while no field is known. */
export function FieldSelect({
  label,
  value,
  fields,
  noneLabel,
  onChange,
}: {
  label: string;
  value: string | null;
  fields: readonly string[];
  noneLabel: string;
  onChange: (value: string | null) => void;
}) {
  const id = useId();
  if (fields.length === 0) {
    // Nothing to choose from yet (no preview, or an empty list): type the field name.
    return (
      <div className="grid gap-1.5">
        <Label htmlFor={id}>{label}</Label>
        <Input
          id={id}
          value={value ?? ""}
          placeholder={noneLabel}
          maxLength={200}
          className="font-mono text-xs"
          onChange={(event) => onChange(event.target.value.trim() || null)}
        />
      </div>
    );
  }
  const options = value !== null && !fields.includes(value) ? [value, ...fields] : fields;
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value ?? NONE} onValueChange={(next) => onChange(next === NONE ? null : next)}>
        <SelectTrigger id={id} className="w-full font-mono text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{noneLabel}</SelectItem>
          {options.map((field) => (
            <SelectItem key={field} value={field} className="font-mono text-xs">
              {field}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** "Alert when": new elements, non-empty list, a count, or a field value. */
export function ItemConditionFields({
  request,
  fields,
  onChange,
}: {
  request: RequestDraft;
  fields: readonly string[];
  onChange: (request: RequestDraft) => void;
}) {
  const ids = useId();
  const set = <K extends keyof RequestDraft>(key: K, value: RequestDraft[K]) =>
    onChange({ ...request, [key]: value });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="grid gap-1.5 sm:col-span-2">
        <Label htmlFor={`${ids}-condition`}>{t("field_alertWhen")}</Label>
        <Select
          value={request.condition}
          onValueChange={(value: ItemConditionKind) => set("condition", value)}
        >
          <SelectTrigger id={`${ids}-condition`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ITEM_CONDITION_KINDS.map((kind) => (
              <SelectItem key={kind} value={kind}>
                {itemConditionLabel(kind)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {request.condition === "count-at-least" && (
        <div className="grid gap-1.5">
          <Label htmlFor={`${ids}-min`}>{t("field_min")}</Label>
          <Input
            id={`${ids}-min`}
            type="number"
            min={1}
            value={request.min}
            onChange={(event) => set("min", event.target.value)}
          />
        </div>
      )}
      {request.condition === "field-equals" && (
        <>
          <FieldSelect
            label={t("field_field")}
            value={request.fieldPath || null}
            fields={fields}
            noneLabel={t("fieldNone")}
            onChange={(value) => set("fieldPath", value ?? "")}
          />
          <div className="grid gap-1.5">
            <Label htmlFor={`${ids}-value`}>{t("field_value")}</Label>
            <Input
              id={`${ids}-value`}
              value={request.fieldValue}
              maxLength={200}
              placeholder="Available"
              onChange={(event) => set("fieldValue", event.target.value)}
            />
          </div>
        </>
      )}
    </div>
  );
}
