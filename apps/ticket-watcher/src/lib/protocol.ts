import { defineMessaging } from "@repo/extension-kit/messaging";
import { z } from "zod";
import {
  AVAILABILITY_STATES,
  BLOCK_REASONS,
  deliverySchema,
  fastSettingsSchema,
  REASON_CODES,
  requestCandidateSchema,
  rollingParamSchema,
  STRATEGY_IDS,
  snapshotSchema,
  watcherPatchSchema,
  watchSpecSchema,
} from "./model";

const watcherId = z.object({ id: z.string().min(1).max(64) });

export const availabilitySchema = z.object({
  state: z.enum(AVAILABILITY_STATES),
  reason: z.enum(REASON_CODES),
  detail: z.string().max(300),
  selector: z.string().max(2000).nullable(),
});

export const compactItemSchema = z.object({
  id: z.string().max(200),
  start: z.string().max(40).nullable(),
  end: z.string().max(40).nullable(),
  label: z.string().max(120).nullable(),
});

export const checkResultSchema = z.object({
  availability: availabilitySchema,
  /** Request watchers: elements left after filters (capped) and their total. */
  items: z
    .object({ list: z.array(compactItemSchema).max(100), total: z.number().int() })
    .nullable(),
  blocked: z.enum(BLOCK_REASONS).nullable(),
  /** HTTP status of the fetched copy; null when the live page was read. */
  status: z.number().int().nullable(),
});
export type CheckResult = z.infer<typeof checkResultSchema>;

export const previewSchema = z.object({
  status: z.number().int(),
  contentType: z.string().max(200),
  body: z.string().max(300_000),
  truncated: z.boolean(),
});

const checkRequest = z.object({
  /** "fetch": download `url` from the tab and read the copy; "dom": read the live page. */
  source: z.enum(["fetch", "dom"]),
  url: z.url({ protocol: /^https?$/ }),
  strategy: z.enum(STRATEGY_IDS),
  spec: watchSpecSchema,
  /** "dom" only: how long to wait for a single-page app to render something readable. */
  settleMs: z.number().int().min(0).max(15_000),
});

/** The only contract between contexts: every message is declared and validated here. */
export const messaging = defineMessaging({
  // offscreen -> background: the clock (every second, not throttled like tab timers).
  tick: { input: z.object({ at: z.number() }), output: z.boolean() },
  // background -> offscreen
  setTickRate: {
    input: z.object({ ms: z.number().int().min(100).max(1000) }),
    output: z.boolean(),
  },
  playSound: { input: z.object({ kind: z.enum(["available", "blocked"]) }), output: z.boolean() },
  // background -> watcher content script
  ping: { input: z.undefined(), output: z.literal(true) },
  check: { input: checkRequest, output: checkResultSchema },
  /** Fast refresh: the page as text blocks (null snapshot = the zone is not valid CSS). */
  snapshot: {
    input: z.object({
      zone: z.string().max(300).nullable(),
      settleMs: z.number().int().min(0).max(2000),
    }),
    output: z.object({
      snapshot: snapshotSchema.nullable(),
      blocked: z.enum(BLOCK_REASONS).nullable(),
    }),
  },
  /** Starts the element picker in the page; answers once it is shown. */
  pickElement: {
    input: z.object({ hint: z.string().max(300), done: z.string().max(300) }),
    output: z.boolean(),
  },
  /** Data requests the page made (Performance API), newest first. */
  listRequests: { input: z.undefined(), output: z.array(z.string().max(4000)).max(30) },
  preview: {
    input: z.object({
      url: z.url({ protocol: /^https?$/ }),
      rolling: z.array(rollingParamSchema).max(10),
    }),
    output: previewSchema,
  },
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
  // popup -> background: fast refresh of the active tab.
  fastStart: {
    input: fastSettingsSchema.extend({
      tabId: z.number().int(),
      url: z.url({ protocol: /^https?$/ }),
      title: z.string().max(200),
    }),
    output: z.boolean(),
  },
  fastUpdate: {
    input: fastSettingsSchema.pick({ intervalMs: true, sensitivity: true }),
    output: z.boolean(),
  },
  /** Popup -> background: open the element picker in a tab (strings in the user's language). */
  pickZone: {
    input: z.object({
      tabId: z.number().int(),
      hint: z.string().max(300),
      done: z.string().max(300),
    }),
    output: z.boolean(),
  },
  /** Content script -> background: the element picked as the fast refresh zone. */
  zonePicked: { input: z.object({ selector: z.string().min(1).max(300) }), output: z.boolean() },
  fastStop: { input: z.undefined(), output: z.boolean() },
  fastAcknowledge: { input: z.undefined(), output: z.boolean() },
  fastFocus: { input: z.undefined(), output: z.boolean() },
  // options -> background (expert editor): run in the watcher's tab.
  discoverRequests: { input: watcherId, output: z.array(requestCandidateSchema) },
  previewRequest: {
    input: watcherId.extend({
      url: z.url({ protocol: /^https?$/ }),
      rolling: z.array(rollingParamSchema).max(10),
    }),
    output: previewSchema,
  },
  /** One check with a draft spec, without changing the watcher; detail already localized. */
  testSpec: {
    input: watcherId.extend({ spec: watchSpecSchema }),
    output: checkResultSchema,
  },
});
