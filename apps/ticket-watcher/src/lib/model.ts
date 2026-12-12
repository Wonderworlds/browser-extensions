/** Data model: zod schemas only, safe to import from any context (offscreen included). */
import { THEME_PREFERENCES } from "@repo/ui/lib/theme";
import { z } from "zod";

/** Site strategies; "auto" resolves one from the watched URL. */
export const STRATEGY_IDS = ["auto", "generic", "ticketmaster", "fnac-spectacles"] as const;
export type StrategyId = (typeof STRATEGY_IDS)[number];
export type ConcreteStrategyId = Exclude<StrategyId, "auto">;

/**
 * How a check reads the page: "fetch" downloads the page from inside the tab without
 * reloading it, "reload" really reloads the tab, "auto" fetches and falls back to reloading
 * when the fetched page cannot be read (single-page apps, anti-bot pages).
 */
export const CHECK_MODES = ["auto", "fetch", "reload"] as const;
export type CheckMode = (typeof CHECK_MODES)[number];

export const MIN_INTERVAL_SEC = 3;
export const MAX_INTERVAL_SEC = 600;
/** Below this interval the UI warns that the site is more likely to block the checks. */
export const RISKY_INTERVAL_SEC = 5;
export const MAX_WATCHERS = 20;

const selector = z.string().trim().min(1).max(300);
const pattern = z.string().trim().min(1).max(200);

/** Optional user rule that overrides the strategy's built-in detection. */
export const ruleSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("selector-present"), selector }),
  z.object({ kind: z.literal("selector-absent"), selector }),
  z.object({ kind: z.literal("selector-enabled"), selector }),
  z.object({ kind: z.literal("text-present"), pattern }),
  z.object({ kind: z.literal("text-absent"), pattern }),
]);
export type Rule = z.infer<typeof ruleSchema>;
export type RuleKind = Rule["kind"];
export const RULE_KINDS = [
  "selector-present",
  "selector-absent",
  "selector-enabled",
  "text-present",
  "text-absent",
] as const satisfies readonly RuleKind[];

export const WATCHER_STATUSES = ["running", "paused", "available", "blocked"] as const;
export type WatcherStatus = (typeof WATCHER_STATUSES)[number];

export const watcherSchema = z.object({
  id: z.string().min(1).max(64),
  url: z.url({ protocol: /^https?$/ }),
  title: z.string().max(200),
  tabId: z.number().int().nullable(),
  strategy: z.enum(STRATEGY_IDS),
  mode: z.enum(CHECK_MODES),
  intervalSec: z.number().int().min(MIN_INTERVAL_SEC).max(MAX_INTERVAL_SEC),
  rule: ruleSchema.nullable(),
  status: z.enum(WATCHER_STATUSES),
  createdAt: z.number(),
});
export type Watcher = z.infer<typeof watcherSchema>;

/** Editable fields of a watcher. */
export const watcherPatchSchema = watcherSchema
  .pick({ title: true, strategy: true, mode: true, intervalSec: true, rule: true })
  .partial();
export type WatcherPatch = z.infer<typeof watcherPatchSchema>;

export const AVAILABILITY_STATES = ["available", "unavailable", "unknown"] as const;
export type AvailabilityState = (typeof AVAILABILITY_STATES)[number];

/** Why a page was judged (un)available; the UI turns it into a localized sentence. */
export const REASON_CODES = [
  "actionEnabled",
  "actionDisabled",
  "soldOutText",
  "noSignal",
  "selectorFound",
  "selectorMissing",
  "selectorDisabled",
  "selectorGone",
  "selectorStillPresent",
  "textFound",
  "textMissing",
  "invalidSelector",
  "invalidPattern",
] as const;
export type ReasonCode = (typeof REASON_CODES)[number];

export const BLOCK_REASONS = ["challenge", "queue", "rate-limited", "forbidden"] as const;
export type BlockReason = (typeof BLOCK_REASONS)[number];

export const TAB_MODES = ["dedicated", "shared", "background", "minimized", "unknown"] as const;
export type TabMode = (typeof TAB_MODES)[number];

export const CHANNEL_IDS = ["desktop", "ntfy", "telegram"] as const;
export type ChannelId = (typeof CHANNEL_IDS)[number];

export const deliverySchema = z.object({
  channel: z.enum(CHANNEL_IDS),
  ok: z.boolean(),
  ms: z.number().nonnegative(),
  error: z.string().max(300).nullable(),
});
export type Delivery = z.infer<typeof deliverySchema>;

export const blockStateSchema = z.object({
  reason: z.enum(BLOCK_REASONS),
  since: z.number(),
  attempts: z.number().int().nonnegative(),
  notified: z.boolean(),
});
export type BlockState = z.infer<typeof blockStateSchema>;

/** What the background learns while running a watcher (never edited by the UI). */
export const runtimeSchema = z.object({
  lastCheckAt: z.number().nullable(),
  nextCheckAt: z.number(),
  checks: z.number().int().nonnegative(),
  /** Real delays between the last checks, in ms: shows background-tab throttling. */
  intervalsMs: z.array(z.number().nonnegative()).max(30),
  errors: z.number().int().nonnegative(),
  lastError: z.string().max(300).nullable(),
  /** The fetched page proved unreadable: this watcher reloads the tab instead. */
  fetchUnusable: z.boolean(),
  block: blockStateSchema.nullable(),
  lastState: z.enum(AVAILABILITY_STATES),
  reason: z.enum(REASON_CODES).nullable(),
  /** Text taken from the page that supports `reason` (button label, matched words...). */
  detail: z.string().max(300),
  /** Element that proved availability, highlighted when the user opens the tab. */
  selector: z.string().max(2000).nullable(),
  availableAt: z.number().nullable(),
  acknowledged: z.boolean(),
  deliveries: z.array(deliverySchema).max(CHANNEL_IDS.length),
  tabMode: z.enum(TAB_MODES),
});
export type Runtime = z.infer<typeof runtimeSchema>;

export function initialRuntime(now: number): Runtime {
  return {
    lastCheckAt: null,
    nextCheckAt: now,
    checks: 0,
    intervalsMs: [],
    errors: 0,
    lastError: null,
    fetchUnusable: false,
    block: null,
    lastState: "unknown",
    reason: null,
    detail: "",
    selector: null,
    availableAt: null,
    acknowledged: false,
    deliveries: [],
    tabMode: "unknown",
  };
}

/** Notification channels. Holds secrets (topic, bot token): local storage only, never sync. */
export const channelsSchema = z.object({
  desktop: z.object({ enabled: z.boolean(), sound: z.boolean() }),
  ntfy: z.object({
    enabled: z.boolean(),
    server: z.url({ protocol: /^https?$/ }),
    topic: z
      .string()
      .trim()
      .regex(/^[\w-]{0,64}$/),
    urgent: z.boolean(),
  }),
  telegram: z.object({
    enabled: z.boolean(),
    token: z
      .string()
      .trim()
      .regex(/^(\d{3,20}:[\w-]{20,80})?$/),
    chatId: z
      .string()
      .trim()
      .regex(/^(-?\d{1,20}|@\w{4,64})?$/),
  }),
});
export type Channels = z.infer<typeof channelsSchema>;

/** User preferences, synced across browsers. */
/** Languages shipped in public/_locales; "system" follows the browser. */
export const LANGUAGES = ["en", "fr"] as const;
export type Language = (typeof LANGUAGES)[number];
export const LANGUAGE_PREFERENCES = ["system", ...LANGUAGES] as const;
export type LanguagePreference = (typeof LANGUAGE_PREFERENCES)[number];

export const settingsSchema = z.object({
  theme: z.enum(THEME_PREFERENCES),
  language: z.enum(LANGUAGE_PREFERENCES),
});
export type Settings = z.infer<typeof settingsSchema>;
