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
import { Trash2Icon } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { t } from "@/lib/i18n";
import { modeLabel, ruleKindLabel, statusLabel, strategyLabel } from "@/lib/labels";
import {
  CHECK_MODES,
  type CheckMode,
  RISKY_INTERVAL_SEC,
  RULE_KINDS,
  STRATEGY_IDS,
  type StrategyId,
  type Watcher,
} from "@/lib/model";
import { messaging } from "@/lib/protocol";
import { draftToPatch, type RuleChoice, toDraft, type WatcherDraft } from "@/lib/watcher-draft";

/** Settings of one watcher. */
export function WatcherForm({ watcher }: { watcher: Watcher }) {
  const ids = useId();
  const [draft, setDraft] = useState(() => toDraft(watcher));
  const set = <K extends keyof WatcherDraft>(key: K, value: WatcherDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const interval = Number(draft.interval);

  const save = async () => {
    const patch = draftToPatch(draft);
    if (!patch) {
      toast.error(t("invalidForm"));
      return;
    }
    await messaging.sendMessage("updateWatcher", { id: watcher.id, patch });
    toast.success(t("saved"));
  };

  return (
    <form
      className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="grid gap-1.5 sm:col-span-2">
        <div className="flex items-center gap-2">
          <Label htmlFor={`${ids}-title`} className="flex-1">
            {t("field_title")}
          </Label>
          <span className="text-muted-foreground text-xs">{statusLabel(watcher.status)}</span>
        </div>
        <Input
          id={`${ids}-title`}
          value={draft.title}
          maxLength={200}
          onChange={(event) => set("title", event.target.value)}
        />
        <a
          href={watcher.url}
          target="_blank"
          rel="noreferrer"
          className="truncate text-muted-foreground text-xs underline-offset-2 hover:underline"
        >
          {watcher.url}
        </a>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor={`${ids}-strategy`}>{t("field_strategy")}</Label>
        <Select
          value={draft.strategy}
          onValueChange={(value: StrategyId) => set("strategy", value)}
        >
          <SelectTrigger id={`${ids}-strategy`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STRATEGY_IDS.map((id) => (
              <SelectItem key={id} value={id}>
                {strategyLabel(id)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor={`${ids}-mode`}>{t("field_mode")}</Label>
        <Select value={draft.mode} onValueChange={(value: CheckMode) => set("mode", value)}>
          <SelectTrigger id={`${ids}-mode`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CHECK_MODES.map((mode) => (
              <SelectItem key={mode} value={mode}>
                {modeLabel(mode)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-muted-foreground text-xs">{t("modeHelp")}</p>
      </div>

      <div className="grid content-start gap-1.5">
        <Label htmlFor={`${ids}-interval`}>{t("field_interval")}</Label>
        <Input
          id={`${ids}-interval`}
          type="number"
          inputMode="numeric"
          min={3}
          max={600}
          value={draft.interval}
          onChange={(event) => set("interval", event.target.value)}
        />
        {interval > 0 && interval < RISKY_INTERVAL_SEC && (
          <p className="rounded-md bg-warning-muted px-2 py-1.5 text-warning text-xs">
            {t("intervalRisky", [String(RISKY_INTERVAL_SEC)])}
          </p>
        )}
      </div>

      <div className="grid content-start gap-1.5">
        <Label htmlFor={`${ids}-rule`}>{t("field_rule")}</Label>
        <Select
          value={draft.ruleKind}
          onValueChange={(value: RuleChoice) => set("ruleKind", value)}
        >
          <SelectTrigger id={`${ids}-rule`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(["none", ...RULE_KINDS] as const).map((kind) => (
              <SelectItem key={kind} value={kind}>
                {ruleKindLabel(kind)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {draft.ruleKind !== "none" && (
          <Input
            aria-label={t("field_ruleValue")}
            placeholder={t("field_ruleValue")}
            value={draft.ruleValue}
            maxLength={300}
            onChange={(event) => set("ruleValue", event.target.value)}
          />
        )}
      </div>

      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button
          type="button"
          variant="ghost"
          onClick={() => messaging.sendMessage("deleteWatcher", { id: watcher.id })}
        >
          <Trash2Icon />
          {t("deleteWatcher")}
        </Button>
        <Button type="submit">{t("save")}</Button>
      </div>
    </form>
  );
}
