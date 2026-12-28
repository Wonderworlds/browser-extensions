import { defineValidatedItem } from "@repo/extension-kit/storage";
import { THEME_PREFERENCES } from "@repo/ui/lib/theme";
import { z } from "@/lib/zod";
import { EMPTY_LIBRARY, librarySchema } from "./model";
import { GROUPS } from "./progress";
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

export const LAYOUTS = ["table", "cards"] as const;
export const MIN_COLUMNS = 2;
export const MAX_COLUMNS = 6;
/** Sections of the filters next to the cards. */
export const FILTER_SECTIONS = ["rating", "state", "tags", "sites"] as const;
export type FilterSection = (typeof FILTER_SECTIONS)[number];

/** What the works of the library page are grouped by, one section each. */
export const GROUPINGS = ["none", "saga", "author"] as const;
export type GroupBy = (typeof GROUPINGS)[number];

/** How the library page is displayed. */
export const libraryViewSchema = z.object({
  layout: z.enum(LAYOUTS),
  /** Cards in a row, when the window is wide enough. */
  columns: z.number().int().min(MIN_COLUMNS).max(MAX_COLUMNS),
  groupBy: z.enum(GROUPINGS).default("none"),
  /** The other ones are folded. */
  openFilters: z.array(z.enum(FILTER_SECTIONS)),
});
export type LibraryView = z.infer<typeof libraryViewSchema>;

/** Written directly by the library page. */
export const libraryView = defineValidatedItem("local:libraryView", {
  schema: libraryViewSchema,
  fallback: { layout: "table", columns: 3, groupBy: "none", openFilters: [] },
  version: 1,
});

/** Choices of the panel, kept from a page to another. Tags and types belong to one list. */
export const panelViewSchema = z.object({
  listId: z.string(),
  /** Id of a type, or of a tab of the library. */
  tab: z.string(),
  /** The one chosen on a site that has a type of its own, until another such site is read. */
  siteTab: z.object({ siteId: z.string(), tab: z.string() }).nullable().default(null),
  favorites: z.boolean(),
  groups: z.array(z.enum(GROUPS)),
  tags: z.array(z.string()),
  excluded: z.array(z.string()),
  anyTag: z.boolean(),
});
export type PanelView = z.infer<typeof panelViewSchema>;

/** Written directly by the panel. */
export const panelView = defineValidatedItem("local:panelView", {
  schema: panelViewSchema.nullable(),
  fallback: null,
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
