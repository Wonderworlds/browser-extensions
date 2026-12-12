import { Button } from "@repo/ui/components/button";
import { Label } from "@repo/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/ui/components/select";
import { Separator } from "@repo/ui/components/separator";
import { EyeIcon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { t } from "@/lib/i18n";
import { messaging } from "@/lib/protocol";
import { analyzeJson, type ListCandidate, suggestRolling } from "@/lib/requests";
import type { RequestDraft } from "@/lib/watcher-draft";
import { FiltersEditor } from "./FiltersEditor";
import {
  FieldSelect,
  ItemConditionFields,
  messageOf,
  RequestPicker,
  RollingDates,
} from "./RequestParts";

const ROOT = "__root__";

interface PreviewState {
  status: number;
  lists: ListCandidate[];
}

/** Selects a list and takes the guessed fields for whatever the user has not chosen yet. */
export function pickList(request: RequestDraft, list: ListCandidate): RequestDraft {
  // An empty list shows no fields: keep what the user chose until elements show up.
  const keep = (value: string | null, guess: string | null) =>
    list.fields.length === 0 || (value !== null && list.fields.includes(value)) ? value : guess;
  return {
    ...request,
    listPath: list.path,
    idPath: keep(request.idPath, list.idPath),
    startPath: keep(request.startPath, list.startPath),
    endPath: keep(request.endPath, list.endPath),
    labelPath: keep(request.labelPath, list.labelPath),
  };
}

function parseLists(body: string): ListCandidate[] | null {
  try {
    return analyzeJson(JSON.parse(body));
  } catch {
    return null;
  }
}

/**
 * Expert editor of a request watcher: pick a request the page made (or paste a cURL command),
 * preview its JSON, choose the list and its fields, the condition and the filters.
 */
export function RequestEditor({
  watcherId,
  pageUrl,
  request,
  onChange,
}: {
  watcherId: string;
  pageUrl: string;
  request: RequestDraft;
  onChange: (request: RequestDraft) => void;
}) {
  const ids = useId();
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const set = <K extends keyof RequestDraft>(key: K, value: RequestDraft[K]) =>
    onChange({ ...request, [key]: value });
  const fields = preview?.lists.find((list) => list.path === request.listPath)?.fields ?? [];

  const runPreview = async (next: RequestDraft) => {
    setBusy(true);
    try {
      const response = await messaging.sendMessage("previewRequest", {
        id: watcherId,
        url: next.url,
        rolling: next.rolling,
      });
      const lists = parseLists(response.body);
      if (!lists) {
        toast.error(t("reason_notJson"));
      }
      setPreview({ status: response.status, lists: lists ?? [] });
      // Keep the chosen list if the response still has it, else take the first; guess fields.
      const target = lists?.find((list) => list.path === next.listPath) ?? lists?.[0];
      if (target) {
        onChange(pickList(next, target));
      }
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  const chooseUrl = (url: string) => {
    const next = { ...request, url, rolling: suggestRolling(url) };
    onChange(next);
    void runPreview(next);
  };

  const lists = preview?.lists ?? [{ path: request.listPath, count: 0 }];
  return (
    <div className="grid grid-cols-1 gap-4">
      <RequestPicker
        watcherId={watcherId}
        origin={new URL(pageUrl).origin}
        url={request.url}
        onPick={chooseUrl}
      />
      <RollingDates
        url={request.url}
        rolling={request.rolling}
        onChange={(rolling) => set("rolling", rolling)}
      />

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="secondary"
          disabled={!request.url || busy}
          onClick={() => void runPreview(request)}
        >
          <EyeIcon />
          {t("requestPreview")}
        </Button>
        {preview && (
          <span className="text-muted-foreground text-sm">
            {preview.lists.length > 0
              ? t("requestPreviewInfo", [String(preview.status), String(preview.lists.length)])
              : t("requestPreviewEmpty")}
          </span>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor={`${ids}-list`}>{t("field_list")}</Label>
          <Select
            value={request.listPath || ROOT}
            onValueChange={(value) => {
              const path = value === ROOT ? "" : value;
              const picked = preview?.lists.find((list) => list.path === path);
              onChange(picked ? pickList(request, picked) : { ...request, listPath: path });
            }}
          >
            <SelectTrigger id={`${ids}-list`} className="w-full font-mono text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {lists.map((list) => (
                <SelectItem key={list.path || ROOT} value={list.path || ROOT}>
                  {t("listOption", [list.path || t("listRoot"), String(list.count)])}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {!preview && <p className="text-muted-foreground text-xs">{t("fieldsHelp")}</p>}
        </div>
        <FieldSelect
          label={t("field_start")}
          value={request.startPath}
          fields={fields}
          noneLabel={t("fieldNone")}
          onChange={(value) => set("startPath", value)}
        />
        <FieldSelect
          label={t("field_end")}
          value={request.endPath}
          fields={fields}
          noneLabel={t("fieldNone")}
          onChange={(value) => set("endPath", value)}
        />
        <FieldSelect
          label={t("field_id")}
          value={request.idPath}
          fields={fields}
          noneLabel={t("fieldWhole")}
          onChange={(value) => set("idPath", value)}
        />
        <FieldSelect
          label={t("field_label")}
          value={request.labelPath}
          fields={fields}
          noneLabel={t("fieldNone")}
          onChange={(value) => set("labelPath", value)}
        />
      </div>

      <Separator />
      <ItemConditionFields request={request} fields={fields} onChange={onChange} />
      <Separator />

      <div className="grid gap-3">
        <div>
          <span className="font-medium text-sm">{t("filtersTitle")}</span>
          <p className="text-muted-foreground text-xs">
            {request.startPath ? t("filtersHelp") : t("filtersNeedDate")}
          </p>
        </div>
        {request.startPath && (
          <FiltersEditor
            filters={request.filters}
            onChange={(filters) => set("filters", filters)}
          />
        )}
      </div>
    </div>
  );
}
