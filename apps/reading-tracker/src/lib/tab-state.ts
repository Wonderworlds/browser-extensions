import { z } from "@/lib/zod";
import { analysisSchema, chapterNumber, originSchema, webUrl } from "./model";

/**
 * What the extension shows and knows in one tab. Owned by the background, read by the panel and
 * the toast. Stored in `local:tabs` because, in Firefox, a frame displayed in a page has no access
 * to `storage.session`. Emptied when the browser starts.
 */

const id = z.string();
/** Given to `library.undo`. */
const undo = z.string().nullable();

export const WORK_MATCH_REASONS = ["title", "altTitle", "externalId"] as const;

/** One question or message at a time, always displayed in the page, never in the panel. */
export const toastSchema = z.discriminatedUnion("kind", [
  // Flow 1: sites
  z.object({ kind: z.literal("askSite"), origin: originSchema }),
  /** `typeId`: the one chosen for the site, kept to ask again. */
  z.object({
    kind: z.literal("siteDenied"),
    origin: originSchema,
    typeId: z.string().nullable().optional(),
  }),
  /** The page shows no work: invites to open a chapter. */
  z.object({ kind: z.literal("siteAdded"), host: z.string() }),
  /** Same address structure as a followed site: probably its new domain. */
  z.object({
    kind: z.literal("siteMoved"),
    origin: originSchema,
    siteId: id,
    siteName: z.string(),
  }),
  z.object({ kind: z.literal("noZone"), siteId: id }),

  // Flow 2: works
  /** Unknown work: follow, edit, link to a work of the library, ignore. */
  z.object({ kind: z.literal("newWork") }),
  /** Reading page whose title was not found. */
  z.object({ kind: z.literal("unknownTitle") }),
  z.object({ kind: z.literal("added"), workId: id, undo }),
  z.object({ kind: z.literal("ignored"), title: z.string(), undo }),
  /** Similar title: "is it the same work?" */
  z.object({
    kind: z.literal("sameWork"),
    workId: id,
    reason: z.enum(WORK_MATCH_REASONS),
  }),
  z.object({ kind: z.literal("severalWorks"), workIds: z.array(id).min(2) }),
  /** Recognised for sure (shared identifier) and linked without asking. */
  z.object({ kind: z.literal("autoLinked"), workId: id, undo }),
  z.object({ kind: z.literal("linked"), workId: id, undo }),
  /** The site cuts the work into other chapters: which one matches the last read one? */
  z.object({ kind: z.literal("numbering"), workId: id }),

  // Flow 3: reading
  z.object({ kind: z.literal("unknownChapter"), workId: id }),
  z.object({
    kind: z.literal("jump"),
    workId: id,
    lastRead: chapterNumber,
    chapter: chapterNumber,
  }),
  /** `rate`: also offers to rate the work. */
  z.object({
    kind: z.literal("finished"),
    workId: id,
    undo,
    rate: z.boolean().default(false),
  }),
  /** Every chapter published is read: offers to rate the work. */
  z.object({ kind: z.literal("caughtUp"), workId: id }),

  // Flow 4: resuming
  z.object({ kind: z.literal("resumed"), workId: id, page: z.number().int().nullable() }),
  /** Address of the next chapter unknown: the last read one was opened. */
  z.object({
    kind: z.literal("nextByButton"),
    workId: id,
    lastRead: chapterNumber,
    next: chapterNumber,
  }),
  /** The chapter no longer exists on this site. `otherSiteId`: another site that has the work. */
  z.object({
    kind: z.literal("missing"),
    workId: id,
    host: z.string(),
    otherSiteId: id.nullable(),
  }),
  /** Something was removed from the panel. */
  z.object({ kind: z.literal("removed"), title: z.string(), undo }),
]);
export type Toast = z.infer<typeof toastSchema>;
export type ToastKind = Toast["kind"];

/** The toast has the stars and the comment: it waits for the user. */
export const asksRating = (toast: Toast): boolean =>
  toast.kind === "caughtUp" || (toast.kind === "finished" && toast.rate);

export const PICK_TARGETS = ["title", "cover", "chapter", "total", "zone"] as const;
export const pickTargetSchema = z.enum(PICK_TARGETS);
export type PickTarget = z.infer<typeof pickTargetSchema>;

/** Element targeted by the user in the page. `at` changes each time, even for the same element. */
export const pickedSchema = z.object({
  target: pickTargetSchema,
  selector: z.string().max(300),
  text: z.string().max(500),
  /** Address of the image, for a cover. */
  image: webUrl.nullable(),
  /** First number found in the text, for a chapter or a total. */
  number: chapterNumber.nullable(),
  at: z.number(),
});
export type Picked = z.infer<typeof pickedSchema>;

export const tabStateSchema = z.object({
  url: z.string(),
  /** null when the page cannot be read: site not followed, or not a web page. */
  analysis: analysisSchema.nullable(),
  siteId: id.nullable(),
  /** The followed work displayed by this page. */
  workId: id.nullable(),
  /** Chapter displayed, in the work's numbers. */
  chapter: chapterNumber.nullable(),
  /** Chapter corrected by the user, in the site's numbers: a new analysis keeps it. */
  givenChapter: chapterNumber.nullable(),
  page: z.number().int().nonnegative(),
  pages: z.number().int().nonnegative(),
  /** "Just a look": this chapter is not counted. */
  peek: z.boolean(),
  panelOpen: z.boolean(),
  /** Work sheet requested by a toast ("see the work"). `at` changes with each request. */
  panelWork: z.object({ workId: id, at: z.number() }).nullable(),
  toast: toastSchema.nullable(),
  /** Page the user came from, when a link of the extension replaced it. */
  back: z.object({ url: webUrl, title: z.string().max(500) }).nullable(),
  /** Set by a link of the extension, used when the page is loaded. */
  opening: z
    .object({
      workId: id,
      kind: z.enum(["position", "next", "last", "work"]),
      page: z.number().int().nullable(),
      ratio: z.number().nullable(),
    })
    .nullable(),
  picked: pickedSchema.nullable(),
  picking: pickTargetSchema.nullable(),
  /** Pages of the unknown work seen in this tab ("offer after a few pages"). */
  seen: z.object({ key: z.string(), count: z.number().int() }).nullable(),
});
export type TabState = z.infer<typeof tabStateSchema>;

export const EMPTY_TAB: TabState = {
  url: "",
  analysis: null,
  siteId: null,
  workId: null,
  chapter: null,
  givenChapter: null,
  page: 0,
  pages: 0,
  peek: false,
  panelOpen: false,
  panelWork: null,
  toast: null,
  back: null,
  opening: null,
  picked: null,
  picking: null,
  seen: null,
};

export const tabStatesSchema = z.record(z.string(), tabStateSchema);
