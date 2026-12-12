import {
  type CheckMode,
  type RuleKind,
  type StrategyId,
  type Watcher,
  watcherPatchSchema,
} from "./model";

export type RuleChoice = RuleKind | "none";

/** A watcher's settings as edited in the options form (raw input values). */
export interface WatcherDraft {
  title: string;
  strategy: StrategyId;
  mode: CheckMode;
  interval: string;
  ruleKind: RuleChoice;
  ruleValue: string;
}

export function toDraft(watcher: Watcher): WatcherDraft {
  const rule = watcher.rule;
  return {
    title: watcher.title,
    strategy: watcher.strategy,
    mode: watcher.mode,
    interval: String(watcher.intervalSec),
    ruleKind: rule?.kind ?? "none",
    ruleValue: rule ? ("selector" in rule ? rule.selector : rule.pattern) : "",
  };
}

/** Turns the draft into a validated patch, or null when a value is invalid. */
export function draftToPatch(draft: WatcherDraft) {
  const value = draft.ruleValue.trim();
  const rule =
    draft.ruleKind === "none"
      ? null
      : draft.ruleKind.startsWith("selector")
        ? { kind: draft.ruleKind, selector: value }
        : { kind: draft.ruleKind, pattern: value };
  const parsed = watcherPatchSchema.safeParse({
    title: draft.title.trim(),
    strategy: draft.strategy,
    mode: draft.mode,
    intervalSec: Number(draft.interval),
    rule,
  });
  return parsed.success ? parsed.data : null;
}
