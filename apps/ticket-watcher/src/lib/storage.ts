import { defineValidatedItem } from "@repo/extension-kit/storage";
import { z } from "zod";
import {
  channelsSchema,
  MAX_WATCHERS,
  runtimeSchema,
  settingsSchema,
  watcherSchema,
} from "./model";

export * from "./model";

export const watchers = defineValidatedItem("local:watchers", {
  schema: z.array(watcherSchema).max(MAX_WATCHERS),
  fallback: [],
  version: 1,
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
