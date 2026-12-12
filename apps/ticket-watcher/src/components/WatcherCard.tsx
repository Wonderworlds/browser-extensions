import { Badge } from "@repo/ui/components/badge";
import { Button } from "@repo/ui/components/button";
import { cn } from "@repo/ui/lib/utils";
import {
  AppWindowIcon,
  CheckIcon,
  ExternalLinkIcon,
  PauseIcon,
  PlayIcon,
  ShieldAlertIcon,
  Trash2Icon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";
import { formatDuration, formatRatio } from "@/lib/format";
import { t } from "@/lib/i18n";
import {
  blockLabel,
  channelLabel,
  errorLabel,
  reasonLabel,
  statusLabel,
  strategyLabel,
  tabModeLabel,
} from "@/lib/labels";
import {
  MIN_INTERVAL_SEC,
  RISKY_INTERVAL_SEC,
  type Runtime,
  SLIDER_MAX_INTERVAL_SEC,
  type Watcher,
  type WatcherStatus,
} from "@/lib/model";
import { messaging } from "@/lib/protocol";
import { resolveStrategy } from "@/lib/strategies/registry";
import { measurePace, shouldSuggestDedicatedWindow } from "@/lib/throttle";
import { IntervalSlider } from "./IntervalSlider";

interface WatcherCardProps {
  watcher: Watcher;
  state: Runtime;
  now: number;
  locale: string;
}

const DOT: Record<WatcherStatus, string> = {
  running: "bg-success",
  available: "bg-success",
  blocked: "bg-warning",
  paused: "bg-muted-foreground",
};

const send = {
  focus: (id: string) => messaging.sendMessage("focusWatcher", { id }),
  ack: (id: string) => messaging.sendMessage("acknowledge", { id }),
  pause: (id: string) => messaging.sendMessage("pauseWatcher", { id }),
  resume: (id: string) => messaging.sendMessage("resumeWatcher", { id }),
  remove: (id: string) => messaging.sendMessage("deleteWatcher", { id }),
  move: (id: string) => messaging.sendMessage("moveToWindow", { id }),
};

interface PanelProps {
  watcher: Watcher;
  state: Runtime;
  now: number;
  duration: (ms: number) => string;
}

function AvailablePanel({ watcher, state, now, duration }: PanelProps) {
  return (
    <>
      <section className="grid gap-2 rounded-md bg-success p-3 text-primary-foreground">
        <p className="font-semibold">{t("availableTitle")}</p>
        {state.availableAt !== null && (
          <p className="text-xs opacity-90">
            {t("detectedAgo", [duration(now - state.availableAt)])}
          </p>
        )}
        {state.reason && <p className="text-xs">{reasonLabel(state.reason, state.detail)}</p>}
        <Button
          size="sm"
          variant="secondary"
          onClick={() => send.focus(watcher.id).then(() => send.ack(watcher.id))}
        >
          {t("goToTab")}
          <ExternalLinkIcon />
        </Button>
      </section>
      {state.deliveries.length > 0 && (
        <ul className="grid gap-1 text-xs" aria-label={t("deliveries")}>
          {state.deliveries.map((delivery) => (
            <li key={delivery.channel} className="flex items-center gap-2">
              {delivery.ok ? (
                <CheckIcon className="size-3.5 text-success" aria-hidden="true" />
              ) : (
                <XIcon className="size-3.5 text-destructive" aria-hidden="true" />
              )}
              <span className="flex-1">{channelLabel(delivery.channel)}</span>
              <span className="text-muted-foreground">
                {delivery.ok ? duration(delivery.ms) : t("deliveryFailed")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function BlockedPanel({ watcher, state, now, duration }: PanelProps) {
  if (!state.block) {
    return null;
  }
  return (
    <section className="grid gap-2 rounded-md border border-warning/60 bg-warning-muted p-3">
      <p className="flex items-center gap-2 font-semibold text-sm">
        <ShieldAlertIcon className="size-4 text-warning" aria-hidden="true" />
        {statusLabel("blocked")} · {blockLabel(state.block.reason)}
      </p>
      <p className="text-xs">{t("blockedText")}</p>
      <p className="text-muted-foreground text-xs">
        {t("blockedSince", [duration(now - state.block.since)])}
      </p>
      <Button size="sm" onClick={() => send.focus(watcher.id)}>
        {t("openToUnblock")}
      </Button>
    </section>
  );
}

/** Real pace vs target: makes background-tab throttling visible. */
function PacePanel({ watcher, state, now, duration, locale }: PanelProps & { locale: string }) {
  const targetMs = watcher.intervalSec * 1000;
  const pace = measurePace(state.intervalsMs, targetMs);
  const suggestWindow = shouldSuggestDedicatedWindow(state.tabMode, pace);
  const degraded = state.tabMode === "background" || state.tabMode === "minimized" || pace.slow;
  const slowedBy =
    pace.slow && pace.ratio !== null
      ? ` · ${t("slowedBy", [formatRatio(pace.ratio, locale)])}`
      : "";
  const lastCheck =
    state.lastCheckAt === null
      ? t("neverChecked")
      : t("lastCheck", [duration(now - state.lastCheckAt)]);

  return (
    <>
      <p
        className={cn(
          "flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs",
          degraded ? "bg-warning-muted text-warning" : "bg-success-muted text-success",
        )}
      >
        {degraded ? (
          <TriangleAlertIcon className="size-3.5" aria-hidden="true" />
        ) : (
          <AppWindowIcon className="size-3.5" aria-hidden="true" />
        )}
        {tabModeLabel(state.tabMode)}
        {slowedBy}
      </p>
      <p className="flex flex-wrap gap-x-3 text-muted-foreground text-xs">
        <span>
          {t("target")} <strong className="text-foreground">{duration(targetMs)}</strong>
        </span>
        <span>
          {t("observed")}{" "}
          <strong className={pace.slow ? "text-warning" : "text-foreground"}>
            {pace.observedMs === null ? "—" : duration(pace.observedMs)}
          </strong>
        </span>
        <span className="ml-auto">
          {lastCheck} · {t("checksCount", [String(state.checks)])}
        </span>
      </p>
      {state.reason && (
        <p className="truncate text-muted-foreground text-xs">
          {reasonLabel(state.reason, state.detail)}
        </p>
      )}
      {suggestWindow && (
        <div className="grid gap-1.5">
          <p className="text-muted-foreground text-xs">{t("moveHint")}</p>
          <Button size="sm" onClick={() => send.move(watcher.id)}>
            <AppWindowIcon />
            {t("moveToWindow")}
          </Button>
        </div>
      )}
    </>
  );
}

/** Check frequency of a watcher, saved when the slider is released. */
function IntervalControl({ watcher, locale }: { watcher: Watcher; locale: string }) {
  const [value, setValue] = useState(watcher.intervalSec);
  return (
    <div className="grid gap-1">
      <IntervalSlider
        label={t("field_interval")}
        value={value}
        min={MIN_INTERVAL_SEC}
        max={SLIDER_MAX_INTERVAL_SEC}
        step={1}
        format={(seconds) => formatDuration(seconds * 1000, locale)}
        onChange={setValue}
        onCommit={(intervalSec) => {
          if (intervalSec !== watcher.intervalSec) {
            void messaging.sendMessage("updateWatcher", { id: watcher.id, patch: { intervalSec } });
          }
        }}
      />
      {value < RISKY_INTERVAL_SEC && (
        <p className="rounded-md bg-warning-muted px-2 py-1 text-warning text-xs">
          {t("intervalRisky", [String(RISKY_INTERVAL_SEC)])}
        </p>
      )}
    </div>
  );
}

function CardActions({ watcher }: { watcher: Watcher }) {
  const { id, status } = watcher;
  return (
    <div className="flex gap-2">
      {status === "available" && (
        <>
          <Button size="sm" variant="outline" className="flex-1" onClick={() => send.ack(id)}>
            {t("dismissAlert")}
          </Button>
          <Button size="sm" variant="outline" className="flex-1" onClick={() => send.resume(id)}>
            {t("keepWatching")}
          </Button>
        </>
      )}
      {status === "paused" && (
        <Button size="sm" variant="outline" className="flex-1" onClick={() => send.resume(id)}>
          <PlayIcon />
          {t("resume")}
        </Button>
      )}
      {(status === "running" || status === "blocked") && (
        <Button size="sm" variant="outline" className="flex-1" onClick={() => send.pause(id)}>
          <PauseIcon />
          {t("pause")}
        </Button>
      )}
      {status !== "available" && (
        <Button
          size="sm"
          variant="outline"
          className="flex-1"
          disabled={watcher.tabId === null}
          onClick={() => send.focus(id)}
        >
          {t("showTab")}
        </Button>
      )}
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={t("deleteWatcher")}
        onClick={() => send.remove(id)}
      >
        <Trash2Icon />
      </Button>
    </div>
  );
}

/** One watcher in the popup: state, real pace vs target, and what to do next. */
export function WatcherCard({ watcher, state, now, locale }: WatcherCardProps) {
  const { status } = watcher;
  const site = strategyLabel(resolveStrategy(watcher.strategy, watcher.url).id);
  const panel: PanelProps = {
    watcher,
    state,
    now,
    duration: (ms) => formatDuration(ms, locale),
  };
  const slowTab =
    status === "running" &&
    shouldSuggestDedicatedWindow(
      state.tabMode,
      measurePace(state.intervalsMs, watcher.intervalSec * 1000),
    );

  return (
    <article
      className={cn(
        "grid gap-2 rounded-lg border p-3",
        status === "paused" && "bg-muted/40",
        slowTab && "border-warning/60",
      )}
      aria-label={watcher.title || watcher.url}
    >
      <div className="flex items-center gap-2">
        <Badge variant="secondary">{site}</Badge>
        <span className="ml-auto flex items-center gap-1.5 text-xs">
          <span className={cn("size-2 rounded-full", DOT[status])} aria-hidden="true" />
          {statusLabel(status)}
        </span>
      </div>
      <p className="truncate font-medium text-sm" title={watcher.url}>
        {watcher.title || watcher.url}
      </p>
      {status === "available" && <AvailablePanel {...panel} />}
      {status === "blocked" && <BlockedPanel {...panel} />}
      {status === "running" && <PacePanel {...panel} locale={locale} />}
      {status !== "available" && (
        <IntervalControl key={watcher.intervalSec} watcher={watcher} locale={locale} />
      )}
      {state.lastError && status !== "available" && (
        <p className="text-destructive text-xs">{t("lastError", [errorLabel(state.lastError)])}</p>
      )}
      <CardActions watcher={watcher} />
    </article>
  );
}
