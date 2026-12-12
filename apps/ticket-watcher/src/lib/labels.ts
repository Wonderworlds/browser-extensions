import { t } from "./i18n";
import type {
  BlockReason,
  ChannelId,
  CheckMode,
  ConcreteStrategyId,
  FastStatus,
  ItemConditionKind,
  PageConditionKind,
  REASON_KINDS,
  ReasonCode,
  Sensitivity,
  StrategyId,
  TabMode,
  WatcherStatus,
  WatchSource,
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

export function conditionLabel(kind: PageConditionKind | "site"): string {
  switch (kind) {
    case "site":
      return t("cond_site");
    case "text-appears":
      return t("cond_textAppears");
    case "text-disappears":
      return t("cond_textDisappears");
    case "count-at-least":
      return t("cond_countAtLeast");
    case "selector-present":
      return t("cond_selectorPresent");
    case "selector-absent":
      return t("cond_selectorAbsent");
    case "selector-enabled":
      return t("cond_selectorEnabled");
  }
}

export function sourceLabel(source: WatchSource): string {
  switch (source) {
    case "site":
      return t("source_site");
    case "page":
      return t("source_page");
    case "request":
      return t("source_request");
  }
}

export function itemConditionLabel(kind: ItemConditionKind): string {
  switch (kind) {
    case "new-items":
      return t("item_newItems");
    case "non-empty":
      return t("item_nonEmpty");
    case "count-at-least":
      return t("item_countAtLeast");
    case "field-equals":
      return t("item_fieldEquals");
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
    case "countReached":
      return t("reason_countReached", [detail]);
    case "countBelow":
      return t("reason_countBelow", [detail]);
    case "itemsFound":
      return t("reason_itemsFound", [detail]);
    case "noItems":
      return t("reason_noItems");
    case "newItems":
      return t("reason_newItems", [detail]);
    case "noNewItems":
      return t("reason_noNewItems", [detail]);
    case "fieldMatched":
      return t("reason_fieldMatched", [detail]);
    case "fieldNotMatched":
      return t("reason_fieldNotMatched");
    case "notJson":
      return t("reason_notJson");
    case "listMissing":
      return t("reason_listMissing", [detail]);
  }
}

/** Known error codes are translated; anything else (HTTP status, browser message) is shown as is. */
export function errorLabel(error: string): string {
  switch (error) {
    case "tabClosed":
      return t("error_tabClosed");
    case "navigated":
      return t("error_navigated");
    case "crossOrigin":
      return t("error_crossOrigin");
    case "invalidZone":
      return t("error_invalidZone");
    default:
      return error;
  }
}

export function fastReasonLabel(kind: (typeof REASON_KINDS)[number], text: string): string {
  switch (kind) {
    case "action":
      return t("fastReason_action", [text]);
    case "soldOutGone":
      return t("fastReason_soldOutGone", [text]);
    case "available":
      return t("fastReason_available", [text]);
    case "count":
      return t("fastReason_count", [text]);
    case "added":
      return t("fastReason_added", [text]);
    case "removed":
      return t("fastReason_removed", [text]);
  }
}

export function fastStatusLabel(status: FastStatus): string {
  switch (status) {
    case "calibrating":
      return t("fastStatus_calibrating");
    case "running":
      return t("fastStatus_running");
    case "changed":
      return t("fastStatus_changed");
    case "blocked":
      return t("fastStatus_blocked");
    case "stopped":
      return t("fastStatus_stopped");
  }
}

export function sensitivityLabel(sensitivity: Sensitivity): string {
  switch (sensitivity) {
    case "low":
      return t("sensitivity_low");
    case "medium":
      return t("sensitivity_medium");
    case "high":
      return t("sensitivity_high");
  }
}
