import { z } from "@/lib/zod";

/** Data model of the library. Everything stored, exported or sent is validated with these schemas. */

const id = z.string().min(1).max(100);
const text = (max: number) => z.string().trim().min(1).max(max);
const timestamp = z.number().int().nonnegative();
/** Chapter number: decimals exist (10.5). */
export const chapterNumber = z.number().finite().nonnegative().max(100_000);

const parseWebUrl = (value: string): URL | null => {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url : null;
  } catch {
    return null;
  }
};

/** Only web addresses: a stored link is opened or displayed later. */
export const webUrl = z
  .string()
  .max(4_000)
  .refine((value) => parseWebUrl(value) !== null, "Expected an http(s) URL");

/** "https://comix.li": scheme, host and port, without a path. */
export const originSchema = z
  .string()
  .max(300)
  .refine((value) => parseWebUrl(value)?.origin === value, "Expected an http(s) origin");

export const WORK_STATES = ["todo", "reading", "paused", "done"] as const;
export const workStateSchema = z.enum(WORK_STATES);
export type WorkState = z.infer<typeof workStateSchema>;

/** `anilist: "12345"`: identifiers shared between sites, the surest way to recognise a work. */
export const externalIdsSchema = z.record(z.string().max(40), z.string().max(200));

export const knownChapterSchema = z.object({ n: chapterNumber, url: webUrl });
export type KnownChapter = z.infer<typeof knownChapterSchema>;

/** A work on one site. Its numbers are the site's own: see `offset`. */
export const sourceSchema = z.object({
  siteId: id,
  /** Identifies the work on this site, whatever the domain: "/n7ee-some-work" (lib/page/address.ts). */
  key: z.string().min(1).max(1_000),
  /** Page of the work (or a chapter when the work page is unknown). */
  url: webUrl,
  title: z.string().max(500),
  total: chapterNumber.nullable(),
  /** The site says that the work is complete. */
  complete: z.boolean(),
  /** Chapter addresses seen so far, sorted by number. */
  chapters: z.array(knownChapterSchema),
  /** Site number = work number + offset. */
  offset: z.number().finite(),
  lastReadAt: timestamp.nullable(),
});
export type Source = z.infer<typeof sourceSchema>;

/** Where the user stopped in an unfinished chapter. `chapter` is the work's number. */
export const positionSchema = z.object({
  chapter: chapterNumber,
  page: z.number().int().nonnegative(),
  /** 0 when the chapter is not made of pages (novels): `ratio` is then used. */
  pages: z.number().int().nonnegative(),
  ratio: z.number().min(0).max(1),
  url: webUrl,
  siteId: id,
  at: timestamp,
});
export type Position = z.infer<typeof positionSchema>;

export const MAX_TYPES = 50;
export const typeNameSchema = text(40);
/** Kind of work, with its own tab in the library. */
export const workTypeSchema = z.object({ id, name: typeNameSchema });
export type WorkType = z.infer<typeof workTypeSchema>;

/** Known ids: the ones of two browsers are the same. The user can remove them like the others. */
export const DEFAULT_TYPES = [
  { id: "manga", name: "Manga" },
  { id: "webtoon", name: "Webtoon" },
  { id: "novel", name: "Novel" },
] as const satisfies readonly WorkType[];

export const MAX_AUTHORS = 20;
/** Stars given by the user, by half. */
export const MAX_RATING = 5;
export const ratingSchema = z.number().min(0.5).max(MAX_RATING).multipleOf(0.5);

/** Names, in the order of the site. */
export const authorsSchema = z.array(text(100)).max(MAX_AUTHORS);

export const workSchema = z.object({
  id,
  title: text(500),
  altTitles: z.array(text(500)).max(100),
  /**
   * null: not known yet, the first site that names them fills them. Then only the user changes
   * them: an empty list stays empty.
   */
  authors: authorsSchema.nullable().default(null),
  /** null: not rated, which is not the lowest rating. */
  rating: ratingSchema.nullable().default(null),
  favorite: z.boolean().default(false),
  /** The rating was already offered when the last chapter published was read: only once. */
  ratingAsked: z.boolean().default(false),
  /** null: no type, as every work added before the types existed. */
  typeId: id.nullable().default(null),
  /**
   * Shared by the versions of a work (the novel, its manga...). Each one keeps its own progress.
   * Alone with its id, a work has no other version (see versions.ts).
   */
  familyId: id.nullable().default(null),
  cover: webUrl.nullable(),
  state: workStateSchema,
  /** Last known chapter, in the work's numbers. */
  total: chapterNumber.nullable(),
  /** Every chapter up to this one is read. */
  readThrough: chapterNumber,
  /** Chapters read beyond `readThrough`, sorted. */
  extra: z.array(chapterNumber),
  position: positionSchema.nullable(),
  /**
   * The work is being read again: its own bookmark, so that the furthest progress above never
   * moves back. `chapter` is the last one read again (0: none yet). null: normal reading.
   */
  reread: z
    .object({ chapter: chapterNumber, position: positionSchema.nullable(), at: timestamp })
    .nullable()
    .default(null),
  /** When each chapter was read: kept for future statistics. */
  history: z.array(z.object({ chapter: chapterNumber, at: timestamp })),
  saga: z.object({ id, volume: z.number().finite().nonnegative().nullable() }).nullable(),
  /** Tag values, unique. Labels live in `library.tags`. */
  tags: z.array(z.string().min(1).max(100)).max(100),
  note: z.string().max(2_000),
  externalIds: externalIdsSchema,
  sources: z.array(sourceSchema).max(50),
  createdAt: timestamp,
  updatedAt: timestamp,
  lastReadAt: timestamp.nullable(),
});
export type Work = z.infer<typeof workSchema>;

/** Unique by `value`, which is always `tagValue(label)`. */
export const tagSchema = z.object({ value: z.string().min(1).max(100), label: text(100) });
export type Tag = z.infer<typeof tagSchema>;

export const sagaSchema = z.object({ id, title: text(500) });
export type Saga = z.infer<typeof sagaSchema>;

export const selectorsSchema = z.object({
  title: z.string().max(300).optional(),
  chapter: z.string().max(300).optional(),
  /** Reading area, when the pages of a chapter are not found alone. */
  zone: z.string().max(300).optional(),
});
export type Selectors = z.infer<typeof selectorsSchema>;

export const siteSchema = z.object({
  id,
  name: text(200),
  /** All addresses of the site (a site that moved keeps its works). The last one is the current one. */
  origins: z.array(originSchema).min(1).max(20),
  enabled: z.boolean(),
  /** `pages`: follow the position in the chapter. `chapter`: only count opened chapters. */
  measure: z.enum(["pages", "chapter"]),
  selectors: selectorsSchema,
  /** Type of the works added from this site; null: asked each time. */
  typeId: id.nullable().default(null),
  addedAt: timestamp,
});
export type Site = z.infer<typeof siteSchema>;

/** A work the user does not want to be asked about again, on any site. */
export const ignoredSchema = z.object({
  id,
  title: z.string().max(500),
  siteId: id,
  key: z.string().max(1_000),
  externalIds: externalIdsSchema,
  at: timestamp,
});
export type Ignored = z.infer<typeof ignoredSchema>;

export const librarySchema = z.object({
  works: z.record(id, workSchema),
  /** In the order of the tabs. */
  types: z
    .array(workTypeSchema)
    .max(MAX_TYPES)
    .default(() => [...DEFAULT_TYPES]),
  tags: z.array(tagSchema),
  sagas: z.array(sagaSchema),
  sites: z.array(siteSchema),
  ignored: z.array(ignoredSchema),
  /** Removed works, so that importing an older file does not bring them back. */
  removed: z.array(z.object({ id, at: timestamp })),
});
export type Library = z.infer<typeof librarySchema>;

export const EMPTY_LIBRARY: Library = {
  works: {},
  types: [...DEFAULT_TYPES],
  tags: [],
  sagas: [],
  sites: [],
  ignored: [],
  removed: [],
};

/** What the content script understood of a page. All numbers are the site's. */
export const analysisSchema = z.object({
  url: webUrl,
  origin: originSchema,
  kind: z.enum(["chapter", "work", "other"]),
  /** Identifies the work on the site; null when the page is not about one work. */
  key: z.string().min(1).max(1_000).nullable(),
  workUrl: webUrl.nullable(),
  title: z.string().max(500).nullable(),
  altTitles: z.array(z.string().max(500)).max(100),
  cover: webUrl.nullable(),
  chapter: chapterNumber.nullable(),
  total: chapterNumber.nullable(),
  /** null: the page does not say. */
  complete: z.boolean().nullable(),
  externalIds: externalIdsSchema,
  /** Genres and tags written by the site, as they are. */
  tags: z.array(z.string().max(100)).max(100).default([]),
  authors: authorsSchema.default([]),
  chapters: z.array(knownChapterSchema).max(5_000),
  /** Number of pages of the chapter found in the document, 0 when none (novels). */
  pages: z.number().int().nonnegative(),
  /** false when the reading area was not found: progress cannot be followed. */
  hasZone: z.boolean(),
  /** The page says that this chapter does not exist (404, removed). */
  missing: z.boolean(),
});
export type PageAnalysis = z.infer<typeof analysisSchema>;

/** One work found in a list of a site (import of a reading list). */
export const scannedWorkSchema = z.object({
  title: text(500),
  key: z.string().min(1).max(1_000),
  url: webUrl,
  cover: webUrl.nullable(),
  /** Last read chapter, when the page shows it. */
  read: chapterNumber.nullable(),
  total: chapterNumber.nullable(),
  /** Empty when the list does not name them. */
  authors: authorsSchema.default([]),
  /** Status that the reader gave to this work; null when only the list tells. */
  state: workStateSchema.nullable().default(null),
});
export type ScannedWork = z.infer<typeof scannedWorkSchema>;

/** A displayed list: its heading or active tab ("Reading", "Completed"). */
export const scannedListSchema = z.object({
  name: z.string().max(200),
  state: workStateSchema,
  works: z.array(scannedWorkSchema).max(5_000),
});
export type ScannedList = z.infer<typeof scannedListSchema>;
