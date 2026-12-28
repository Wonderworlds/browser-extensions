import { defineValidatedItem } from "@repo/extension-kit/storage";
import { THEME_PREFERENCES } from "@repo/ui/lib/theme";
import { z } from "@/lib/zod";
import { EMPTY_LIBRARY, librarySchema } from "./model";
import { tabStatesSchema } from "./tab-state";

export const LANGUAGES = ["fr", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

export const settingsSchema = z.object({
  theme: z.enum(THEME_PREFERENCES),
  /** Default value: settings and files saved before the choice existed. */
  language: z.enum(LANGUAGES).default("fr"),
  /** When to offer to follow an unknown work: after a few pages, at once, or never. */
  offer: z.enum(["pages", "open", "never"]),
  /** Offers to rate a work once it is finished, or once all its chapters are read. */
  askRating: z.boolean().default(true),
  /** The panel takes its own place next to the page instead of floating above it. */
  docked: z.boolean(),
});
export type Settings = z.infer<typeof settingsSchema>;

/** Written directly by the pages of the extension. */
export const settings = defineValidatedItem("local:settings", {
  schema: settingsSchema,
  fallback: { theme: "system", language: "fr", offer: "pages", askRating: true, docked: false },
  version: 1,
});

export const defineLibraryItem = (key: `local:library${string}`) =>
  defineValidatedItem(key, { schema: librarySchema, fallback: EMPTY_LIBRARY, version: 1 });

/**
 * Library of the default list; `libraryItemOf` (lib/lists.ts) gives the one of any list. READ ONLY
 * outside the background: change it with the `library.run` message.
 */
export const libraryItem = defineLibraryItem("local:library");

/** READ ONLY outside the background. Key: tab id. */
export const tabStates = defineValidatedItem("local:tabs", {
  schema: tabStatesSchema,
  fallback: {},
});
