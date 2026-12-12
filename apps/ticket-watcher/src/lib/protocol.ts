import { defineMessaging } from "@repo/extension-kit/messaging";
import { z } from "zod";
import {
  AVAILABILITY_STATES,
  BLOCK_REASONS,
  deliverySchema,
  REASON_CODES,
  ruleSchema,
  STRATEGY_IDS,
  watcherPatchSchema,
} from "./model";

const watcherId = z.object({ id: z.string().min(1).max(64) });

export const availabilitySchema = z.object({
  state: z.enum(AVAILABILITY_STATES),
  reason: z.enum(REASON_CODES),
  detail: z.string().max(300),
  selector: z.string().max(2000).nullable(),
});

export const checkResultSchema = z.object({
  availability: availabilitySchema,
  blocked: z.enum(BLOCK_REASONS).nullable(),
  /** HTTP status of the fetched copy; null when the live page was read. */
  status: z.number().int().nullable(),
});
export type CheckResult = z.infer<typeof checkResultSchema>;

const checkRequest = z.object({
  /** "fetch": download `url` from the tab and read the copy; "dom": read the live page. */
  source: z.enum(["fetch", "dom"]),
  url: z.url({ protocol: /^https?$/ }),
  strategy: z.enum(STRATEGY_IDS),
  rule: ruleSchema.nullable(),
  /** "dom" only: how long to wait for a single-page app to render something readable. */
  settleMs: z.number().int().min(0).max(15_000),
});

/** The only contract between contexts: every message is declared and validated here. */
export const messaging = defineMessaging({
  // offscreen -> background: the clock (every second, not throttled like tab timers).
  tick: { input: z.object({ at: z.number() }), output: z.boolean() },
  // background -> offscreen
  playSound: { input: z.object({ kind: z.enum(["available", "blocked"]) }), output: z.boolean() },
  // background -> watcher content script
  ping: { input: z.undefined(), output: z.literal(true) },
  check: { input: checkRequest, output: checkResultSchema },
  highlight: {
    input: z.object({ selector: z.string().max(2000) }),
    output: z.boolean(),
  },
  // popup / options -> background
  createWatcher: {
    input: z.object({
      tabId: z.number().int(),
      url: z.url({ protocol: /^https?$/ }),
      title: z.string().max(200),
    }),
    output: z.object({ id: z.string() }),
  },
  updateWatcher: {
    input: watcherId.extend({ patch: watcherPatchSchema }),
    output: z.boolean(),
  },
  pauseWatcher: { input: watcherId, output: z.boolean() },
  resumeWatcher: { input: watcherId, output: z.boolean() },
  deleteWatcher: { input: watcherId, output: z.boolean() },
  focusWatcher: { input: watcherId, output: z.boolean() },
  moveToWindow: { input: watcherId, output: z.boolean() },
  acknowledge: { input: watcherId, output: z.boolean() },
  testAlert: { input: z.undefined(), output: z.array(deliverySchema) },
});
