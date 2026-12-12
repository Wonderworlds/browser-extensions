import { t } from "./i18n";
import type {
  BlockReason,
  ChannelId,
  CheckMode,
  ConcreteStrategyId,
  ReasonCode,
  RuleKind,
  StrategyId,
  TabMode,
  WatcherStatus,
} from "./model";

/** Localized labels of the model's codes, in one place so every switch stays exhaustive. */

export function statusLabel(status: WatcherStatus): string {
  switch (status) {
    case "running":
      return t("status_running");
    case "paused":
      return t("status_paused");
    case "available":
      return t("status_available");
    case "blocked":
      return t("status_blocked");
  }
}

export function strategyLabel(id: StrategyId | ConcreteStrategyId): string {
  switch (id) {
    case "auto":
      return t("strategy_auto");
    case "generic":
      return t("strategy_generic");
    case "ticketmaster":
      return t("strategy_ticketmaster");
    case "fnac-spectacles":
      return t("strategy_fnac");
  }
}

export function tabModeLabel(mode: TabMode): string {
  switch (mode) {
    case "dedicated":
      return t("tab_dedicated");
    case "shared":
      return t("tab_shared");
    case "background":
      return t("tab_background");
    case "minimized":
      return t("tab_minimized");
    case "unknown":
      return t("tab_unknown");
  }
}

export function modeLabel(mode: CheckMode): string {
  switch (mode) {
    case "auto":
      return t("mode_auto");
    case "fetch":
      return t("mode_fetch");
    case "reload":
      return t("mode_reload");
  }
}

export function ruleKindLabel(kind: RuleKind | "none"): string {
  switch (kind) {
    case "none":
      return t("rule_none");
    case "selector-present":
      return t("rule_selectorPresent");
    case "selector-absent":
      return t("rule_selectorAbsent");
    case "selector-enabled":
      return t("rule_selectorEnabled");
    case "text-present":
      return t("rule_textPresent");
    case "text-absent":
      return t("rule_textAbsent");
  }
}

export function channelLabel(id: ChannelId): string {
  switch (id) {
    case "desktop":
      return t("channel_desktop");
    case "ntfy":
      return t("channel_ntfy");
    case "telegram":
      return t("channel_telegram");
  }
}

export function blockLabel(reason: BlockReason): string {
  switch (reason) {
    case "challenge":
      return t("block_challenge");
    case "queue":
      return t("block_queue");
    case "forbidden":
      return t("block_forbidden");
    case "rate-limited":
      return t("block_rateLimited");
  }
}

export function reasonLabel(reason: ReasonCode, detail: string): string {
  switch (reason) {
    case "actionEnabled":
      return t("reason_actionEnabled", [detail]);
    case "actionDisabled":
      return t("reason_actionDisabled", [detail]);
    case "soldOutText":
      return t("reason_soldOutText", [detail]);
    case "noSignal":
      return t("reason_noSignal");
    case "selectorFound":
      return t("reason_selectorFound", [detail]);
    case "selectorMissing":
      return t("reason_selectorMissing", [detail]);
    case "selectorDisabled":
      return t("reason_selectorDisabled", [detail]);
    case "selectorGone":
      return t("reason_selectorGone", [detail]);
    case "selectorStillPresent":
      return t("reason_selectorStillPresent", [detail]);
    case "textFound":
      return t("reason_textFound", [detail]);
    case "textMissing":
      return t("reason_textMissing", [detail]);
    case "invalidSelector":
      return t("reason_invalidSelector", [detail]);
    case "invalidPattern":
      return t("reason_invalidPattern", [detail]);
  }
}

/** Known error codes are translated; anything else (HTTP status, browser message) is shown as is. */
export function errorLabel(error: string): string {
  switch (error) {
    case "tabClosed":
      return t("error_tabClosed");
    case "navigated":
      return t("error_navigated");
    default:
      return error;
  }
}
