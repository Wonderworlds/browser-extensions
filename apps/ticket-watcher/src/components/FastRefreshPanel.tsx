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
import { cn } from "@repo/ui/lib/utils";
import {
  CrosshairIcon,
  ExternalLinkIcon,
  PlayIcon,
  SquareIcon,
  TriangleAlertIcon,
  ZapIcon,
} from "lucide-react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { type Browser, browser } from "wxt/browser";
import { IntervalSlider } from "@/components/IntervalSlider";
import { CALIBRATION_RELOADS } from "@/lib/fast/noise";
import { formatDuration } from "@/lib/format";
import { t } from "@/lib/i18n";
import {
  blockLabel,
  errorLabel,
  fastReasonLabel,
  fastStatusLabel,
  sensitivityLabel,
} from "@/lib/labels";
import {
  FAST_MAX_MS,
  FAST_MIN_MS,
  FAST_RISKY_MS,
  FAST_STEP_MS,
  type FastState,
  SENSITIVITIES,
  type Sensitivity,
} from "@/lib/model";
import { messaging } from "@/lib/protocol";
import { fastRefresh, fastSettings } from "@/lib/storage";
import { median } from "@/lib/throttle";
import { originPattern } from "@/lib/ui";

const isActive = (state: FastState | null) =>
  state?.status === "calibrating" || state?.status === "running";

/** Status, pace and the last result of the running (or last) fast refresh. */
function FastStatus({ state, locale }: { state: FastState; locale: string }) {
  const observed = median(state.intervalsMs);
  const duration = (ms: number) => formatDuration(ms, locale);
  const tone =
    state.status === "changed"
      ? "bg-success text-primary-foreground"
      : state.status === "blocked"
        ? "bg-warning-muted text-warning"
        : "bg-muted";
  return (
    <section className={cn("grid gap-1.5 rounded-md p-3 text-sm", tone)} aria-live="polite">
      <p className="flex items-center gap-2 font-semibold">
        {fastStatusLabel(state.status)}
        {state.status === "calibrating" && (
          <span className="font-normal text-xs">
            {Math.min(state.reloads, CALIBRATION_RELOADS)}/{CALIBRATION_RELOADS}
          </span>
        )}
      </p>
      <p className="truncate text-xs opacity-90">{state.title || state.url}</p>
      {state.status === "changed" && (
        <ul className="grid gap-0.5 text-xs">
          {state.reasons.map((reason) => (
            <li key={`${reason.kind}-${reason.text}`}>
              {fastReasonLabel(reason.kind, reason.text)}
            </li>
          ))}
        </ul>
      )}
      {state.block && <p className="text-xs">{blockLabel(state.block)}</p>}
      {state.status === "stopped" && state.error && (
        <p className="text-xs">{errorLabel(state.error)}</p>
      )}
      {state.status !== "changed" && (
        <p className="flex flex-wrap gap-x-3 text-muted-foreground text-xs">
          <span>{t("fastReloads", [String(state.reloads)])}</span>
          <span>
            {t("target")} <strong className="text-foreground">{duration(state.intervalMs)}</strong>
          </span>
          <span>
            {t("observed")}{" "}
            <strong className="text-foreground">
              {observed === null ? "—" : duration(observed)}
            </strong>
          </span>
        </p>
      )}
      {state.status === "changed" && (
        <Button
          size="sm"
          variant="secondary"
          onClick={() =>
            messaging
              .sendMessage("fastFocus", undefined)
              .then(() => messaging.sendMessage("fastAcknowledge", undefined))
          }
        >
          {t("goToTab")}
          <ExternalLinkIcon />
        </Button>
      )}
    </section>
  );
}

/**
 * Popup tab "Fast refresh": reloads the active tab every 0.5–5 s and alerts when the page
 * changes in a relevant way (see lib/fast/score.ts).
 */
export function FastRefreshPanel({
  tab,
  locale,
}: {
  tab: Browser.tabs.Tab | null;
  locale: string;
}) {
  const ids = useId();
  const [state] = useStorageItem(fastRefresh);
  const [settings, setSettings] = useStorageItem(fastSettings);
  const [zone, setZone] = useState(settings.zone ?? "");
  // The zone may also come from the element picker, while the popup was closed.
  useEffect(() => setZone(settings.zone ?? ""), [settings.zone]);
  const running = isActive(state);
  const pattern = tab?.url ? originPattern(tab.url) : null;
  const seconds = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });

  const change = (patch: Partial<typeof settings>, live = true) => {
    const next = { ...settings, ...patch };
    void setSettings(next);
    if (running && live) {
      void messaging.sendMessage("fastUpdate", {
        intervalMs: next.intervalMs,
        sensitivity: next.sensitivity,
      });
    }
  };

  const saveZone = () => void setSettings({ ...settings, zone: zone.trim() || null });

  const pick = () => {
    const tabId = tab?.id;
    if (tabId === undefined || !pattern) {
      return;
    }
    // Must be the first call of the click handler: Chrome requires the user gesture.
    void browser.permissions.request({ origins: [pattern] }).then(async (granted) => {
      if (!granted) {
        toast.error(t("permissionDenied"));
        return;
      }
      try {
        await messaging.sendMessage("pickZone", {
          tabId,
          hint: t("pickerHint"),
          done: t("pickerDone"),
        });
        window.close(); // Let the user click in the page; the popup shows the zone next time.
      } catch (error) {
        toast.error(errorLabel(error instanceof Error ? error.message : String(error)));
      }
    });
  };

  const start = () => {
    const tabId = tab?.id;
    const url = tab?.url;
    if (tabId === undefined || !url || !pattern) {
      return;
    }
    const next = { ...settings, zone: zone.trim() || null };
    // Must be the first call of the click handler: Chrome requires the user gesture.
    void browser.permissions.request({ origins: [pattern] }).then(async (granted) => {
      if (!granted) {
        toast.error(t("permissionDenied"));
        return;
      }
      await setSettings(next);
      await messaging.sendMessage("fastStart", { tabId, url, title: tab?.title ?? "", ...next });
    });
  };

  return (
    <div className="grid content-start gap-3">
      <p className="text-muted-foreground text-xs">{t("fastHelp")}</p>

      <div className="grid gap-1.5">
        <IntervalSlider
          label={t("fastInterval")}
          value={settings.intervalMs}
          min={FAST_MIN_MS}
          max={FAST_MAX_MS}
          step={FAST_STEP_MS}
          format={(ms) => t("fastSeconds", [seconds.format(ms / 1000)])}
          onChange={(intervalMs) => change({ intervalMs }, false)}
          onCommit={(intervalMs) => change({ intervalMs })}
        />
        {settings.intervalMs < FAST_RISKY_MS && (
          <p className="flex items-start gap-1.5 rounded-md bg-warning-muted px-2 py-1.5 text-warning text-xs">
            <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            {t("fastRisky")}
          </p>
        )}
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor={`${ids}-sensitivity`}>{t("fastSensitivity")}</Label>
        <Select
          value={settings.sensitivity}
          onValueChange={(sensitivity: Sensitivity) => change({ sensitivity })}
        >
          <SelectTrigger id={`${ids}-sensitivity`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SENSITIVITIES.map((sensitivity) => (
              <SelectItem key={sensitivity} value={sensitivity}>
                {sensitivityLabel(sensitivity)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor={`${ids}-zone`}>{t("fastZone")}</Label>
        <div className="flex gap-2">
          <Input
            id={`${ids}-zone`}
            value={zone}
            maxLength={300}
            disabled={running}
            placeholder="#offers"
            className="min-w-0 flex-1 font-mono text-xs"
            onChange={(event) => setZone(event.target.value)}
            onBlur={saveZone}
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled={running || !pattern}
            aria-label={t("pickerButton")}
            title={t("pickerButton")}
            onClick={pick}
          >
            <CrosshairIcon />
          </Button>
        </div>
        <p className="text-muted-foreground text-xs">{t("fastZoneHelp")}</p>
      </div>

      {running ? (
        <Button variant="outline" onClick={() => messaging.sendMessage("fastStop", undefined)}>
          <SquareIcon />
          {t("fastStop")}
        </Button>
      ) : (
        <Button disabled={!pattern} onClick={start}>
          {state ? <PlayIcon /> : <ZapIcon />}
          {t("fastStart")}
        </Button>
      )}
      {tab && !pattern && <p className="text-muted-foreground text-xs">{t("cannotWatch")}</p>}

      {state && <FastStatus state={state} locale={locale} />}
    </div>
  );
}
