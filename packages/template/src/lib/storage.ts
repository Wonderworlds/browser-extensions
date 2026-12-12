import { defineValidatedItem } from "@repo/extension-kit/storage";
import { THEME_PREFERENCES } from "@repo/ui/lib/theme";
import { z } from "zod";

/** User preferences, synced across browsers. Bump `version` + add a migration on shape change. */
export const settingsSchema = z.object({
  enabled: z.boolean(),
  greeting: z.string().trim().min(1).max(60),
  theme: z.enum(THEME_PREFERENCES),
});
export type Settings = z.infer<typeof settingsSchema>;

export const settings = defineValidatedItem("sync:settings", {
  schema: settingsSchema,
  fallback: { enabled: true, greeting: "Hello from the template 👋", theme: "system" },
  version: 1,
});

/** Number of clicks on the injected widget (device-local). */
export const clickCount = defineValidatedItem("local:clickCount", {
  schema: z.number().int().nonnegative(),
  fallback: 0,
});
