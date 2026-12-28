import { defineMessaging } from "@repo/extension-kit/messaging";
import { z } from "@/lib/zod";
import { commandSchema } from "./commands";
import { listNameSchema } from "./lists";
import { analysisSchema, chapterNumber, originSchema, scannedListSchema, webUrl } from "./model";
import { passwordSchema } from "./password";
import { pickedSchema, pickTargetSchema, toastSchema } from "./tab-state";

const id = z.string().min(1).max(100);
const done = z.undefined().or(z.null());
const none = z.undefined().or(z.null());
/** Tab concerned. Omitted by a frame displayed in the page: the sender's tab is used. */
const tab = z.object({ tabId: z.number().int().optional() });

/** Frames displayed over the page by the content script. */
export const pageViewSchema = z.object({
  panel: z.enum(["closed", "floating", "docked"]),
  toast: z.boolean(),
  /** Page that the question of the toast is about; null for a message that follows the user. */
  about: z.string().nullable(),
});

/**
 * The only contract between contexts.
 *
 * Contexts: the background; the content script (one per followed page, untrusted); the pages of the
 * extension: `panel.html` and `toast.html` (frames in the page, or the browser's side panel) and
 * the options page. In Firefox a frame displayed in a page only has the APIs of a content script
 * (storage.local, runtime, i18n): no `tabs`, `permissions`, `sidebarAction`. So the panel and the
 * toast ask the background for everything.
 */
export const messaging = defineMessaging({
  // ---- Pages of the extension -> background (refused when sent by a content script) ----

  /** Tab in which the sender is displayed; null in the browser's side panel or an own tab. */
  "tab.id": { input: none, output: z.number().int().nullable() },

  /**
   * Changes the library of `listId`: the list displayed by the sender, even if its window has just
   * changed. Omitted: the list that the window of the sender shows now. `undo` is given to `library.undo`; null
   * when nothing changed.
   */
  "library.run": {
    input: z.intersection(commandSchema, z.object({ listId: id.optional() })),
    output: z.object({ undo: z.string().nullable() }),
  },
  /** false when it is too late (only the last ones are kept). */
  "library.undo": { input: z.object({ undo: z.string() }), output: z.boolean() },

  /** List shown by the window of the tab. */
  "list.current": { input: tab, output: id },
  /**
   * Shows a list in the window of the tab. A protected one stays open there until another one is
   * chosen or the window is closed. false: wrong password.
   */
  "list.choose": {
    input: tab.extend({ listId: id, password: passwordSchema.optional() }),
    output: z.boolean(),
  },
  "list.create": {
    input: z.object({ name: listNameSchema, password: passwordSchema.optional() }),
    output: z.object({ listId: id }),
  },
  /**
   * Sets, changes or removes (null) the password of a list. `current` is needed when it has one,
   * unless `forgotten`. false: wrong current password.
   */
  "list.protect": {
    input: z.object({
      listId: id,
      password: passwordSchema.nullable(),
      current: passwordSchema.optional(),
      forgotten: z.boolean().optional(),
    }),
    output: z.boolean(),
  },
  "list.rename": { input: z.object({ listId: id, name: listNameSchema }), output: done },
  /** For good, with its works. */
  "list.remove": { input: z.object({ listId: id }), output: done },
  /** Moves works. `undo` as above. `refused`: wrong password of the list `to`. */
  "list.move": {
    input: z.object({
      from: id,
      to: id,
      workIds: z.array(id).min(1),
      password: passwordSchema.optional(),
    }),
    output: z.object({ undo: z.string().nullable(), refused: z.boolean() }),
  },

  /** Opens what `resumeTarget` says, in the current tab unless `newTab` (ctrl+click). */
  "nav.openWork": {
    input: tab.extend({
      workId: id,
      /** Chapter to open, in the work's numbers. Omitted: resume. */
      chapter: chapterNumber.optional(),
      /** "Read on this site". Omitted: the last one read. */
      siteId: id.optional(),
      /** Start of the chapter instead of the saved page. */
      fromStart: z.boolean().optional(),
      newTab: z.boolean(),
      /** Shows the new tab at once, which otherwise opens behind. */
      front: z.boolean().optional(),
    }),
    /** false when no address is known. */
    output: z.boolean(),
  },
  "nav.back": { input: tab, output: done },
  /** Does not offer to go back any more. */
  "nav.stay": { input: tab, output: done },
  /** Opens the options page on a section. */
  "nav.options": {
    input: z.object({ section: z.enum(["library", "settings", "tags"]) }),
    output: done,
  },

  "panel.show": { input: tab.extend({ workId: id.optional() }), output: done },
  "panel.close": { input: tab, output: done },
  /** Docks or floats the panel. In Chrome, call `dockPanel()` of lib/dock.ts instead. */
  "panel.dock": { input: tab.extend({ docked: z.boolean() }), output: done },

  /** Shows a toast in the tab, or closes it (null). */
  "toast.show": { input: tab.extend({ toast: toastSchema.nullable() }), output: done },

  /** The site was allowed (or refused) by the browser: follows it, reads the tab. */
  "site.granted": {
    /**
     * `siteId`: the origin is the new address of this site. `typeId`: type given to the works added
     * from the site, null to ask each time; not given, it does not change.
     */
    input: tab.extend({
      origin: originSchema,
      granted: z.boolean(),
      siteId: id.optional(),
      typeId: id.nullable().optional(),
    }),
    output: done,
  },
  /** Opens the small permission window (Firefox: a frame in a page cannot ask by itself). */
  "site.askPermission": {
    input: tab.extend({
      origin: originSchema,
      siteId: id.optional(),
      typeId: id.nullable().optional(),
    }),
    output: done,
  },
  /** Links the address to a site that moved (after permission). */
  "site.moved": { input: tab.extend({ origin: originSchema, siteId: id }), output: done },

  /** Follows the work of the page, with the user's corrections. Then shows `added`. */
  "work.follow": {
    input: tab.extend({
      title: z.string().trim().min(1).max(500),
      cover: webUrl.nullable(),
      /** Chapter displayed, site's numbers. */
      chapter: chapterNumber.nullable(),
      total: chapterNumber.nullable(),
      /** Chapters before the displayed one are read. */
      previousRead: z.boolean(),
      /** Labels of the tags kept by the user; the unknown ones join the library. */
      tags: z.array(z.string().max(100)).max(100).optional(),
      /** null: without a type. Not given: the one of the site. */
      typeId: id.nullable().optional(),
      /** The work is another version of this one, with its own progress. */
      versionOf: id.optional(),
    }),
    output: z.object({ workId: id }),
  },
  /**
   * Links the work of the page to an existing one. `sameAs`: the site's chapter that matches the
   * last read chapter of the work (other numbering). Then shows `linked`, or `numbering`.
   */
  "work.link": {
    input: tab.extend({ workId: id, sameAs: chapterNumber.optional() }),
    output: done,
  },
  /** Never offers the work of the page again. Then shows `ignored`. */
  "work.ignore": { input: tab, output: done },
  /** "It is another work": never compares them again, then shows `newWork`. */
  "work.separate": { input: tab, output: done },

  /**
   * The chapter is not the next one. `update`: the reading goes on from here (chapters skipped are
   * read, chapters already read are read again). `goto`: opens the chapter to resume. `peek`:
   * nothing is counted.
   */
  "reading.jump": {
    input: tab.extend({ choice: z.enum(["update", "goto", "peek"]) }),
    output: done,
  },
  "reading.peek": { input: tab.extend({ peek: z.boolean() }), output: done },
  /** The user gives the chapter of the page (site's number) when it was not found. */
  "reading.chapter": { input: tab.extend({ chapter: chapterNumber }), output: done },
  "reading.fromStart": { input: tab, output: done },

  /** Lets the user target an element in the page. The answer arrives in `TabState.picked`. */
  "page.pick": { input: tab.extend({ target: pickTargetSchema }), output: z.boolean() },
  "page.cancelPick": { input: tab, output: done },
  /** Saves the element picked last as the site's selector (title, chapter or zone). */
  "page.savePick": { input: tab, output: done },
  /** Reads the page again; false when it cannot be read. */
  "page.analyse": { input: tab, output: z.boolean() },
  /**
   * Genres and tags that the site gives to a work. `url`: page of the work, on the site of the
   * tab, read without opening it. Omitted: the work displayed. null when it cannot be read.
   */
  "page.tags": {
    input: tab.extend({ url: webUrl.optional() }),
    output: z.array(z.string().max(100)).nullable(),
  },
  /** Lists of works displayed by the page (import). null when the page cannot be read. */
  "page.scan": { input: tab, output: z.array(scannedListSchema).nullable() },

  // ---- Content script -> background (untrusted: only about its own tab) ----

  /** Sent at load and on each address change. Answers how to follow the page. */
  "page.seen": {
    input: analysisSchema,
    output: z.object({
      /** Page to scroll to (resume), then `ratio` for texts. */
      scrollTo: z
        .object({ page: z.number().int().nullable(), ratio: z.number().nullable() })
        .nullable(),
      /** Follow the scrolling and send `page.progress`. */
      follow: z.boolean(),
    }),
  },
  "page.progress": {
    input: z.object({
      url: webUrl,
      page: z.number().int().nonnegative(),
      pages: z.number().int().nonnegative(),
      ratio: z.number().min(0).max(1),
      /** The end of the chapter was reached. */
      end: z.boolean(),
    }),
    output: done,
  },
  /** The user pressed the site's "next chapter" control (button, link or key). */
  "page.next": { input: z.object({ url: webUrl }), output: done },
  "page.picked": { input: pickedSchema.omit({ at: true }).nullable(), output: done },
  /** List shown by the window of the page. */
  "page.list": { input: none, output: id },
  /** What to display in this tab when the page is loaded. */
  "page.view": { input: none, output: pageViewSchema },

  // ---- Background -> content script (`tabs.sendMessage`) ----

  "content.view": { input: pageViewSchema, output: done },
  "content.analyse": { input: none, output: analysisSchema },
  /**
   * Reads the page of the work without opening it (same site only): a chapter page rarely says how
   * many chapters exist. null when it cannot be read.
   */
  "content.learn": { input: z.object({ url: webUrl }), output: analysisSchema.nullable() },
  "content.scan": { input: none, output: z.array(scannedListSchema) },
  "content.pick": {
    input: z.object({ target: pickTargetSchema, hint: z.string(), done: z.string() }),
    output: done,
  },
  "content.cancelPick": { input: none, output: done },
  "content.scrollTo": {
    input: z.object({ page: z.number().int().nullable(), ratio: z.number().nullable() }),
    output: done,
  },
});

export type PageView = z.infer<typeof pageViewSchema>;
