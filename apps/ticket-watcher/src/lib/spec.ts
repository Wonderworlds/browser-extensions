import { z } from "zod";

/**
 * What a watcher waits for, as one pipeline: a source gives elements, filters keep the wanted
 * ones, a condition decides when to alert. The easy and expert editors write the same shape.
 */

const text = z.string().trim().min(1).max(200);
const selector = z.string().trim().min(1).max(300);
/** Dotted path into JSON: "data.slots", "offers.0.price"; "" is the root. */
const jsonPath = z
  .string()
  .trim()
  .max(200)
  .regex(/^([\w$-]+(\.[\w$-]+)*)?$/);

// --- Page conditions (easy mode: text and numbers; expert adds selectors and regex) --------

export const pageConditionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("text-appears"), text, regex: z.boolean() }),
  z.object({ kind: z.literal("text-disappears"), text, regex: z.boolean() }),
  z.object({
    kind: z.literal("count-at-least"),
    text,
    /** "number": read the number written next to the text ("3 places"); "occurrences": count the text. */
    count: z.enum(["number", "occurrences"]),
    min: z.number().int().min(1).max(100_000),
  }),
  z.object({ kind: z.literal("selector-present"), selector }),
  z.object({ kind: z.literal("selector-absent"), selector }),
  z.object({ kind: z.literal("selector-enabled"), selector }),
]);
export type PageCondition = z.infer<typeof pageConditionSchema>;
export type PageConditionKind = PageCondition["kind"];
export const EASY_PAGE_KINDS = [
  "text-appears",
  "text-disappears",
  "count-at-least",
] as const satisfies readonly PageConditionKind[];
export const EXPERT_PAGE_KINDS = [
  ...EASY_PAGE_KINDS,
  "selector-present",
  "selector-absent",
  "selector-enabled",
] as const satisfies readonly PageConditionKind[];

// --- Requests (expert mode) ------------------------------------------------------------------

/** A date query parameter recomputed at every check: today + offsetDays. */
export const rollingParamSchema = z.object({
  param: z.string().min(1).max(100),
  offsetDays: z.number().int().min(-365).max(365),
});
export type RollingParam = z.infer<typeof rollingParamSchema>;

export const requestSpecSchema = z.object({
  /** Same-site GET URL, replayed from the watched tab with its cookies. Never stores cookies. */
  url: z.url({ protocol: /^https?$/ }),
  rolling: z.array(rollingParamSchema).max(10),
  /** Where the list of elements is in the JSON ("" = the root is the list). */
  listPath: jsonPath,
  /** Field identifying an element across checks; null = the whole element. */
  idPath: jsonPath.nullable(),
  /** Date fields used by the filters and the alert text; null = none. */
  startPath: jsonPath.nullable(),
  endPath: jsonPath.nullable(),
  /** Field shown in alerts when there is no date. */
  labelPath: jsonPath.nullable(),
});
export type RequestSpec = z.infer<typeof requestSpecSchema>;

export const itemConditionSchema = z.discriminatedUnion("kind", [
  /** An element never seen before (default: no repeated alerts for the same slot). */
  z.object({ kind: z.literal("new-items") }),
  z.object({ kind: z.literal("non-empty") }),
  z.object({ kind: z.literal("count-at-least"), min: z.number().int().min(1).max(100_000) }),
  z.object({ kind: z.literal("field-equals"), path: jsonPath.min(1), value: z.string().max(200) }),
]);
export type ItemCondition = z.infer<typeof itemConditionSchema>;
export type ItemConditionKind = ItemCondition["kind"];
export const ITEM_CONDITION_KINDS = [
  "new-items",
  "non-empty",
  "count-at-least",
  "field-equals",
] as const satisfies readonly ItemConditionKind[];

// --- Filters on dated elements ---------------------------------------------------------------

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const filtersSchema = z.object({
  /** Days kept, 0 = Sunday … 6 = Saturday; empty keeps every day. */
  weekdays: z.array(z.number().int().min(0).max(6)).max(7),
  /** Start time window, local time; null = no limit. */
  timeFrom: time.nullable(),
  timeTo: time.nullable(),
  /** Inclusive local-date ranges to leave out. */
  excluded: z.array(z.object({ from: day, to: day })).max(50),
  /** Ignore elements starting sooner than this. */
  minLeadMinutes: z
    .number()
    .int()
    .min(0)
    .max(60 * 24 * 30),
});
export type Filters = z.infer<typeof filtersSchema>;
export const NO_FILTERS: Filters = {
  weekdays: [],
  timeFrom: null,
  timeTo: null,
  excluded: [],
  minLeadMinutes: 0,
};

// --- The spec --------------------------------------------------------------------------------

export const watchSpecSchema = z.discriminatedUnion("source", [
  /** The site strategy's built-in detection. */
  z.object({ source: z.literal("site") }),
  z.object({ source: z.literal("page"), condition: pageConditionSchema }),
  z.object({
    source: z.literal("request"),
    request: requestSpecSchema,
    condition: itemConditionSchema,
    filters: filtersSchema,
  }),
]);
export type WatchSpec = z.infer<typeof watchSpecSchema>;
export type WatchSource = WatchSpec["source"];

export const EDITOR_MODES = ["easy", "expert"] as const;
export type EditorMode = (typeof EDITOR_MODES)[number];

/** Converts a v1 watcher rule into a v2 spec (storage migration). */
export function specFromLegacyRule(rule: unknown): WatchSpec {
  const legacy = z
    .object({ kind: z.string(), selector: z.string().optional(), pattern: z.string().optional() })
    .safeParse(rule);
  if (!legacy.success) {
    return { source: "site" };
  }
  const { kind, selector: css = "", pattern: regex = "" } = legacy.data;
  const condition: unknown =
    kind === "text-present"
      ? { kind: "text-appears", text: regex, regex: true }
      : kind === "text-absent"
        ? { kind: "text-disappears", text: regex, regex: true }
        : { kind, selector: css };
  const parsed = pageConditionSchema.safeParse(condition);
  return parsed.success ? { source: "page", condition: parsed.data } : { source: "site" };
}
