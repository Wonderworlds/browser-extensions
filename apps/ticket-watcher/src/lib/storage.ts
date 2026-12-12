import { defineValidatedItem } from "@repo/extension-kit/storage";
import { z } from "zod";
import {
  channelsSchema,
  fastSettingsSchema,
  fastStateSchema,
  MAX_CANDIDATES_PER_ORIGIN,
  MAX_WATCHERS,
  requestCandidateSchema,
  runtimeSchema,
  settingsSchema,
  specFromLegacyRule,
  watcherSchema,
} from "./model";

export * from "./model";

export const watchers = defineValidatedItem("local:watchers", {
  schema: z.array(watcherSchema).max(MAX_WATCHERS),
  fallback: [],
  version: 2,
  migrations: {
    // v2: the single optional rule becomes a watch spec (site / page / request).
    2: (previous) =>
      (Array.isArray(previous) ? previous : []).map((watcher: Record<string, unknown>) => {
        const { rule, ...rest } = watcher;
        return {
          ...rest,
          spec: specFromLegacyRule(rule),
          editorMode: rule ? "expert" : "easy",
        };
      }),
  },
});

export const requestCandidates = defineValidatedItem("local:requestCandidates", {
  schema: z.record(z.string(), z.array(requestCandidateSchema).max(MAX_CANDIDATES_PER_ORIGIN)),
  fallback: {},
});

export const runtime = defineValidatedItem("local:runtime", {
  schema: z.record(z.string(), runtimeSchema),
  fallback: {},
  version: 1,
});

export const channels = defineValidatedItem("local:channels", {
  schema: channelsSchema,
  fallback: {
    desktop: { enabled: true, sound: true },
    ntfy: { enabled: false, server: "https://ntfy.sh", topic: "", urgent: true },
    telegram: { enabled: false, token: "", chatId: "" },
  },
  version: 1,
});

export const settings = defineValidatedItem("sync:settings", {
  schema: settingsSchema,
  fallback: { theme: "system", language: "system" },
  version: 2,
  migrations: {
    // v2: language preference, defaulting to the browser's language.
    2: (previous) => ({ ...(previous as object), language: "system" }),
  },
});

/** The running fast refresh (one tab at a time). Session storage: gone when the browser closes. */
export const fastRefresh = defineValidatedItem("session:fastRefresh", {
  schema: fastStateSchema.nullable(),
  fallback: null,
});

/** Last fast refresh settings, offered again next time. */
export const fastSettings = defineValidatedItem("local:fastSettings", {
  schema: fastSettingsSchema,
  fallback: { intervalMs: 2_000, sensitivity: "medium", zone: null },
});
