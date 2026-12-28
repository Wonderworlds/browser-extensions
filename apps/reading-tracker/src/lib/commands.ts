import { z } from "@/lib/zod";
import {
  authorsSchema,
  chapterNumber,
  DEFAULT_TYPES,
  externalIdsSchema,
  type Ignored,
  type Library,
  librarySchema,
  MAX_TYPES,
  originSchema,
  positionSchema,
  ratingSchema,
  type Source,
  selectorsSchema,
  siteSchema,
  sourceSchema,
  typeNameSchema,
  type Work,
  type WorkType,
  webUrl,
  workSchema,
  workStateSchema,
  workTypeSchema,
} from "./model";
import {
  currentRead,
  isRead,
  markRead,
  markUnread,
  maxRead,
  rereadOf,
  toSiteNumber,
  toWorkNumber,
} from "./progress";
import { fold, tagValue } from "./text";
import { linkVersions, unlinkVersion } from "./versions";
import { findType, isTypeTaken, knownType } from "./work-types";

/**
 * Every change of the library goes through one command, applied by the background: a single
 * writer, so two tabs never overwrite each other. `applyCommand` is pure and returns the same
 * object when nothing changes.
 */

const id = z.string().min(1).max(100);
const ids = z.array(id).min(1).max(10_000);
const source = sourceSchema.omit({ lastReadAt: true });

/** A work to create. `id` is chosen by the caller, so it can link to it at once. */
export const newWorkSchema = workSchema
  .omit({
    createdAt: true,
    updatedAt: true,
    history: true,
    lastReadAt: true,
    reread: true,
    rating: true,
    favorite: true,
    ratingAsked: true,
    familyId: true,
  })
  .partial({
    altTitles: true,
    authors: true,
    cover: true,
    total: true,
    readThrough: true,
    extra: true,
    position: true,
    saga: true,
    tags: true,
    note: true,
    externalIds: true,
    sources: true,
    typeId: true,
  })
  /** The work is another version of this one. */
  .extend({ versionOf: id.optional() });

const commands = [
  z.object({ type: z.literal("addWorks"), works: z.array(newWorkSchema).min(1).max(5_000) }),
  z.object({
    type: z.literal("editWork"),
    id,
    patch: workSchema
      .pick({ title: true, altTitles: true, cover: true, total: true, saga: true, note: true })
      .partial()
      // Not from the schema of a work: their defaults would erase them at each edit.
      .extend({
        authors: authorsSchema.optional(),
        rating: ratingSchema.nullable().optional(),
        favorite: z.boolean().optional(),
      }),
  }),
  /** The rating was offered: not asked again at each new chapter. */
  z.object({ type: z.literal("askedRating"), id }),
  z.object({ type: z.literal("setState"), ids, state: workStateSchema }),
  z.object({ type: z.literal("removeWorks"), ids }),

  /** null: without a type. */
  z.object({ type: z.literal("setType"), ids, typeId: id.nullable() }),
  z.object({ type: z.literal("addType"), id, name: typeNameSchema }),
  z.object({ type: z.literal("renameType"), id, name: typeNameSchema }),
  /** `to`: the type given to its works and its sites instead. */
  z.object({ type: z.literal("removeType"), id, to: id.nullable() }),

  /** The two works are versions of the same story. `newId`: names the group, if there is none. */
  z.object({ type: z.literal("linkVersions"), id, otherId: id, newId: id }),
  z.object({ type: z.literal("unlinkVersion"), id }),
  /** Creates another version of a work, to start, as `newId`. */
  z.object({ type: z.literal("addVersion"), id, newId: id, typeId: id.nullable() }),

  /** Adds a site to a work, or replaces the source with the same site and key. */
  z.object({ type: z.literal("linkSource"), id, source, altTitle: z.string().max(500).optional() }),
  z.object({ type: z.literal("unlinkSource"), id, siteId: id, key: z.string() }),
  /** What a page teaches about a source, in the site's numbers. Never lowers progress. */
  z.object({
    type: z.literal("learnSource"),
    id,
    siteId: id,
    key: z.string(),
    total: chapterNumber.nullable(),
    complete: z.boolean().nullable(),
    chapters: sourceSchema.shape.chapters,
    externalIds: externalIdsSchema,
    altTitles: workSchema.shape.altTitles,
    authors: authorsSchema,
    cover: webUrl.nullable(),
  }),

  // Reading. Chapters are the work's numbers.
  z.object({
    type: z.literal("readChapters"),
    id,
    chapters: z.array(chapterNumber).min(1),
    siteId: id.optional(),
  }),
  /**
   * Moves the bookmark back to `chapter` to read what follows again; the furthest progress is
   * kept. `finished`: the chapter was just read again. null: stops, back to the furthest chapter.
   */
  z.object({
    type: z.literal("reread"),
    id,
    chapter: chapterNumber.nullable(),
    finished: z.boolean().optional(),
    siteId: id.optional(),
  }),
  z.object({ type: z.literal("unreadChapter"), id, chapter: chapterNumber }),
  /** "I have read up to chapter N": corrects the progress in both directions. */
  z.object({ type: z.literal("setReadThrough"), id, chapter: chapterNumber }),
  z.object({
    type: z.literal("setPosition"),
    id,
    position: positionSchema.omit({ at: true }),
  }),

  // Tags are given by label or value; `tagValue` decides which tag it is.
  z.object({
    type: z.literal("tagWorks"),
    ids,
    add: z.array(z.string().max(100)),
    remove: z.array(z.string().max(100)),
  }),
  /** Renames a tag; merges it when the new value belongs to another tag. */
  z.object({ type: z.literal("renameTag"), value: z.string(), label: z.string().max(100) }),
  /** Their works lose them. */
  z.object({ type: z.literal("deleteTags"), values: z.array(z.string()).min(1).max(10_000) }),

  z.object({ type: z.literal("addSaga"), id, title: z.string().trim().min(1).max(500) }),
  /** Puts a work in the saga of this name, created as `newId` if needed. No name: in none. */
  z.object({
    type: z.literal("setSaga"),
    id,
    title: z.string().trim().max(500),
    volume: chapterNumber.nullable(),
    newId: id,
  }),
  z.object({
    type: z.literal("editSaga"),
    id,
    title: z.string().trim().min(1).max(500),
  }),

  z.object({ type: z.literal("addSite"), site: siteSchema.omit({ addedAt: true }) }),
  z.object({
    type: z.literal("editSite"),
    id,
    patch: siteSchema
      .pick({ name: true, enabled: true, measure: true })
      .partial()
      .extend({ typeId: id.nullable().optional() }),
    selectors: selectorsSchema.optional(),
  }),
  z.object({ type: z.literal("addOrigin"), id, origin: originSchema }),
  /** Works and their progress stay in the library. */
  z.object({ type: z.literal("removeSite"), id }),

  z.object({
    type: z.literal("ignore"),
    id,
    title: z.string().max(500),
    siteId: id,
    key: z.string().max(1_000),
    externalIds: externalIdsSchema,
  }),
  z.object({ type: z.literal("unignore"), id }),

  /** The content of an exported file. `merge` keeps the furthest progress of both sides. */
  z.object({
    type: z.literal("importLibrary"),
    library: librarySchema,
    mode: z.enum(["merge", "replace"]),
  }),
] as const;

export const commandSchema = z.discriminatedUnion("type", commands);
export type Command = z.infer<typeof commandSchema>;
type CommandOf<T extends Command["type"]> = Extract<Command, { type: T }>;

/** Drops the keys set to `undefined`: they would erase stored values. */
function defined<T extends object>(value: T): { [K in keyof T]?: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as {
    [K in keyof T]?: Exclude<T[K], undefined>;
  };
}

function updateWork(
  library: Library,
  workId: string,
  now: number,
  update: (work: Work) => Partial<Work> | null,
): Library {
  const work = library.works[workId];
  const patch = work ? update(work) : null;
  if (!work || !patch) {
    return library;
  }
  return {
    ...library,
    works: { ...library.works, [workId]: { ...work, ...patch, updatedAt: now } },
  };
}

const uniqueBy = <T>(items: readonly T[], key: (item: T) => unknown): T[] => [
  ...new Map(items.map((item) => [key(item), item])).values(),
];

const mergeTitles = (work: Work, titles: readonly string[]): string[] =>
  uniqueBy([...work.altTitles, ...titles].filter(Boolean).toReversed(), fold)
    .toReversed()
    .filter((title) => fold(title) !== fold(work.title))
    .slice(0, 100);

type NewWork = CommandOf<"addWorks">["works"][number];

function newWork(given: NewWork, now: number): Work {
  const readThrough = given.readThrough ?? 0;
  return {
    id: given.id,
    title: given.title,
    state: given.state,
    altTitles: given.altTitles ?? [],
    authors: given.authors ?? null,
    typeId: given.typeId ?? null,
    familyId: null,
    cover: given.cover ?? null,
    total: given.total ?? null,
    readThrough,
    extra: given.extra ?? [],
    position: given.position ?? null,
    reread: null,
    rating: null,
    favorite: false,
    ratingAsked: false,
    saga: given.saga ?? null,
    note: given.note ?? "",
    externalIds: given.externalIds ?? {},
    sources: given.sources ?? [],
    tags: [],
    history: [],
    createdAt: now,
    updatedAt: now,
    lastReadAt: readThrough > 0 || given.state === "reading" ? now : null,
  };
}

function addWorks(library: Library, { works }: CommandOf<"addWorks">, now: number): Library {
  let next = library;
  for (const given of works) {
    const { tags = [], versionOf } = given;
    const added = newWork(given, now);
    const work = { ...added, typeId: knownType(library.types, added.typeId) };
    next = { ...next, works: { ...next.works, [work.id]: work } };
    if (tags.length > 0) {
      next = tagWorks(next, { type: "tagWorks", ids: [work.id], add: tags, remove: [] }, now);
    }
    if (versionOf !== undefined) {
      next = linkVersions(next, versionOf, work.id, work.id, now);
    }
  }
  return next;
}

function addVersion(library: Library, command: CommandOf<"addVersion">, now: number): Library {
  const work = library.works[command.id];
  if (!work || library.works[command.newId]) {
    return library;
  }
  const { title, altTitles, authors, cover } = work;
  const version = { id: command.newId, title, altTitles, authors, cover, typeId: command.typeId };
  const works = [{ ...version, state: "todo" as const, versionOf: work.id }];
  return addWorks(library, { type: "addWorks", works }, now);
}

function tagWorks(library: Library, command: CommandOf<"tagWorks">, now: number): Library {
  const add = uniqueBy(
    command.add.map((label) => ({ value: tagValue(label), label: label.trim() })),
    (tag) => tag.value,
  ).filter((tag) => tag.value);
  const known = new Set(library.tags.map((tag) => tag.value));
  const created = add.filter((tag) => !known.has(tag.value));
  const remove = new Set(command.remove.map(tagValue));
  let next = created.length > 0 ? { ...library, tags: [...library.tags, ...created] } : library;
  for (const workId of command.ids) {
    next = updateWork(next, workId, now, (work) => {
      const tags = [...new Set([...work.tags, ...add.map((tag) => tag.value)])].filter(
        (value) => !remove.has(value),
      );
      return tags.join("\n") === work.tags.join("\n") ? null : { tags };
    });
  }
  return next;
}

/** Replaces a tag value on every work (`null` removes it). */
function replaceTag(library: Library, from: string, to: string | null, now: number): Library {
  let next = library;
  for (const work of Object.values(library.works)) {
    if (work.tags.includes(from)) {
      next = updateWork(next, work.id, now, ({ tags }) => ({
        tags: [...new Set(tags.flatMap((tag) => (tag === from ? (to ?? []) : tag)))],
      }));
    }
  }
  return next;
}

function renameTag(library: Library, command: CommandOf<"renameTag">, now: number): Library {
  const value = tagValue(command.label);
  if (!value || !library.tags.some((tag) => tag.value === command.value)) {
    return library;
  }
  const label = command.label.trim();
  const merged = value !== command.value && library.tags.some((tag) => tag.value === value);
  const tags = merged
    ? library.tags.filter((tag) => tag.value !== command.value)
    : library.tags.map((tag) => (tag.value === command.value ? { value, label } : tag));
  const next = { ...library, tags };
  return value === command.value ? next : replaceTag(next, command.value, value, now);
}

/** After a reading change: starts the work, and ends it when the site says it is complete. */
function readingState(work: Work, reading: Pick<Work, "readThrough" | "extra">): Partial<Work> {
  const complete = work.sources.some((item) => item.complete);
  const all = work.total !== null && work.total > 0 && reading.readThrough >= work.total;
  if (complete && all) {
    return { ...reading, state: "done" };
  }
  return { ...reading, state: "reading" };
}

/** A chapter never read before, met while reading again: the bookmark moves too. */
function movedReread(
  work: Work,
  reading: Pick<Work, "readThrough" | "extra">,
  chapter: number,
  now: number,
): Work["reread"] {
  const old = rereadOf(work);
  return old && chapter < maxRead(reading)
    ? { chapter: Math.max(chapter, old.chapter), position: null, at: now }
    : null;
}

const seenOn = (work: Work, siteId: string | undefined, now: number): Source[] =>
  work.sources.map((item) => (item.siteId === siteId ? { ...item, lastReadAt: now } : item));

function reread(library: Library, command: CommandOf<"reread">, now: number): Library {
  const { chapter, finished = false, siteId } = command;
  return updateWork(library, command.id, now, (work) => {
    if (chapter === null) {
      return work.reread ? { reread: null } : null;
    }
    return {
      // The furthest chapter is reached: the reading simply goes on.
      reread: chapter < maxRead(work) ? { chapter, position: null, at: now } : null,
      state: work.state === "paused" ? "reading" : work.state,
      history: finished ? [...work.history, { chapter, at: now }] : work.history,
      lastReadAt: now,
      sources: seenOn(work, siteId, now),
    };
  });
}

function setPosition(library: Library, command: CommandOf<"setPosition">, now: number): Library {
  return updateWork(library, command.id, now, (work) => {
    const position = { ...command.position, at: now };
    const { chapter, siteId } = position;
    const again = rereadOf(work);
    const place =
      again && (chapter < maxRead(work) || isRead(work, chapter))
        ? { reread: { ...again, position, at: now } }
        : { position };
    return {
      ...place,
      state: work.state === "todo" || work.state === "paused" ? "reading" : work.state,
      lastReadAt: now,
      sources: seenOn(work, siteId, now),
    };
  });
}

function readChapters(library: Library, command: CommandOf<"readChapters">, now: number): Library {
  return updateWork(library, command.id, now, (work) => {
    let reading: Pick<Work, "readThrough" | "extra"> = work;
    for (const chapter of command.chapters) {
      reading = markRead(reading, chapter);
    }
    if (reading.readThrough === work.readThrough && reading.extra.length === work.extra.length) {
      return null; // Read again: nothing new.
    }
    const { position } = work;
    const finished = position !== null && command.chapters.includes(position.chapter);
    return {
      // "Done" is only left by the user: reading a bonus chapter does not reopen the work.
      ...(work.state === "done" ? reading : readingState(work, reading)),
      position: finished ? null : position,
      reread: command.siteId
        ? movedReread(work, reading, Math.max(...command.chapters), now)
        : work.reread,
      history: [...work.history, ...command.chapters.map((chapter) => ({ chapter, at: now }))],
      lastReadAt: now,
      sources: seenOn(work, command.siteId, now),
    };
  });
}

const MAX_CHAPTERS = 300;
const CHAPTERS_BEHIND = 50;

/** Keeps the addresses around the reading point: the site's pages teach the others again. */
export function trimChapters(chapters: Source["chapters"], siteChapter: number) {
  if (chapters.length <= MAX_CHAPTERS) {
    return chapters;
  }
  const current = chapters.findIndex((chapter) => chapter.n >= siteChapter);
  const wanted = (current < 0 ? chapters.length : current) - CHAPTERS_BEHIND;
  const start = Math.min(Math.max(0, wanted), chapters.length - MAX_CHAPTERS);
  return chapters.slice(start, start + MAX_CHAPTERS);
}

/** null when the page names nobody: another one may. */
const someOf = (names: string[]): string[] | null => (names.length > 0 ? names : null);

function learnSource(library: Library, command: CommandOf<"learnSource">, now: number): Library {
  return updateWork(library, command.id, now, (work) => {
    const index = work.sources.findIndex(
      (item) => item.siteId === command.siteId && item.key === command.key,
    );
    const known = work.sources[index];
    if (!known) {
      return null;
    }
    const chapters = trimChapters(
      uniqueBy([...known.chapters, ...command.chapters], (c) => c.n).sort((a, b) => a.n - b.n),
      toSiteNumber(known, currentRead(work)),
    );
    const learned = {
      ...known,
      total: command.total ?? known.total,
      complete: command.complete ?? known.complete,
      chapters,
    };
    // The user may have corrected the total: only a new value from the site changes it.
    const total =
      learned.total !== null && learned.total !== known.total
        ? Math.max(work.total ?? 0, toWorkNumber(known, learned.total))
        : work.total;
    const patch: Partial<Work> = {
      sources: work.sources.with(index, learned),
      total,
      altTitles: mergeTitles(work, command.altTitles),
      authors: work.authors ?? someOf(command.authors),
      externalIds: { ...command.externalIds, ...work.externalIds },
      cover: work.cover ?? command.cover,
    };
    const same = Object.entries(patch).every(
      ([key, value]) => JSON.stringify(value) === JSON.stringify(work[key as keyof Work]),
    );
    if (same) {
      return null;
    }
    const next = { ...work, ...patch };
    return next.state === "reading" ? { ...patch, ...readingState(next, next) } : patch;
  });
}

const readLast = (a: Work, b: Work): Work => ((a.lastReadAt ?? 0) >= (b.lastReadAt ?? 0) ? a : b);

/** What the user thinks of the work: nothing said on one side only is lost. */
const mergeOpinion = (recent: Work, old: Work) => ({
  rating: recent.rating ?? old.rating,
  favorite: recent.favorite || old.favorite,
  ratingAsked: recent.ratingAsked || old.ratingAsked,
  note: recent.note || old.note,
});

/** Two copies of a work: the most recently changed one wins, the furthest progress is kept. */
function mergeWork(a: Work, b: Work): Work {
  const [recent, old] = a.updatedAt >= b.updatedAt ? [a, b] : [b, a];
  const reading = [...recent.extra, ...old.extra].reduce(markRead, {
    readThrough: Math.max(a.readThrough, b.readThrough),
    extra: [] as number[],
  });
  const position =
    (a.position?.at ?? 0) >= (b.position?.at ?? 0)
      ? (a.position ?? b.position)
      : (b.position ?? a.position);
  return {
    ...recent,
    ...reading,
    altTitles: mergeTitles(recent, [old.title, ...old.altTitles]),
    authors: recent.authors ?? old.authors,
    typeId: recent.typeId ?? old.typeId,
    familyId: recent.familyId ?? old.familyId,
    ...mergeOpinion(recent, old),
    cover: recent.cover ?? old.cover,
    total: recent.total === null ? old.total : Math.max(recent.total, old.total ?? 0),
    position,
    // The bookmark of the browser where the work was read last.
    reread: readLast(a, b).reread,
    history: uniqueBy([...old.history, ...recent.history], (h) => `${h.chapter}@${h.at}`).sort(
      (x, y) => x.at - y.at,
    ),
    tags: [...new Set([...recent.tags, ...old.tags])],
    externalIds: { ...old.externalIds, ...recent.externalIds },
    sources: uniqueBy([...old.sources, ...recent.sources], (s) => `${s.siteId} ${s.key}`),
    createdAt: Math.min(a.createdAt, b.createdAt),
    lastReadAt: Math.max(a.lastReadAt ?? 0, b.lastReadAt ?? 0) || null,
  };
}

/** The same work, in other numbers: 1 becomes 1 + `by`. */
function shiftWork(work: Work, by: number): Work {
  const shift = (n: number) => n + by;
  const { total, reread: again } = work;
  const moved = (position: Work["position"]) =>
    position && shift(position.chapter) >= 0
      ? { ...position, chapter: shift(position.chapter) }
      : null;
  return {
    ...work,
    readThrough: work.readThrough > 0 ? Math.max(0, shift(work.readThrough)) : 0,
    extra: work.extra.map(shift).filter((n) => n > 0),
    total: total === null ? null : Math.max(0, shift(total)),
    position: moved(work.position),
    reread: again && {
      ...again,
      chapter: again.chapter > 0 ? Math.max(0, shift(again.chapter)) : 0,
      position: moved(again.position),
    },
    history: work.history
      .map((item) => ({ ...item, chapter: shift(item.chapter) }))
      .filter((item) => item.chapter >= 0),
    sources: work.sources.map((item) => ({ ...item, offset: item.offset - by })),
  };
}

/** Uses the numbers of `mine`, known by a source that both have. */
function alignNumbers(work: Work, mine: Work): Work {
  for (const item of work.sources) {
    const same = mine.sources.find((s) => s.siteId === item.siteId && s.key === item.key);
    if (same) {
      return same.offset === item.offset ? work : shiftWork(work, item.offset - same.offset);
    }
  }
  return work;
}

/** The same versions can be linked in each browser: the works in common tell which groups match. */
function alignFamilies(library: Library, works: Library["works"]): Library["works"] {
  const ids = new Map<string, string>();
  for (const { id: workId, familyId } of Object.values(works)) {
    const own = library.works[workId]?.familyId;
    if (own && familyId) {
      ids.set(familyId, own);
    }
  }
  return Object.fromEntries(
    Object.entries(works).map(([workId, work]) => [
      workId,
      { ...work, familyId: work.familyId && (ids.get(work.familyId) ?? work.familyId) },
    ]),
  );
}

/** Rewrites the ids of `file` that name something `library` already has under another id. */
function alignIds(library: Library, file: Library): Library {
  const siteIds = new Map<string, string>();
  for (const site of file.sites) {
    const same = library.sites.find((known) =>
      known.origins.some((origin) => site.origins.includes(origin)),
    );
    siteIds.set(site.id, same?.id ?? site.id);
  }
  const sagaIds = new Map(
    file.sagas.map((saga) => [
      saga.id,
      library.sagas.find((known) => fold(known.title) === fold(saga.title))?.id ?? saga.id,
    ]),
  );
  const typeIds = new Map(
    file.types.map((type) => [type.id, findType(library.types, type.name)?.id ?? type.id]),
  );
  const typeOf = (typeId: string | null) => typeId && (typeIds.get(typeId) ?? typeId);
  const siteOf = (siteId: string) => siteIds.get(siteId) ?? siteId;
  const placeOf = (position: Work["position"]) =>
    position && { ...position, siteId: siteOf(position.siteId) };
  const known = Object.values(library.works);
  const works: Library["works"] = {};
  for (const given of Object.values(file.works)) {
    const renamed: Work = {
      ...given,
      typeId: typeOf(given.typeId),
      sources: given.sources.map((item) => ({ ...item, siteId: siteOf(item.siteId) })),
      position: placeOf(given.position),
      reread: given.reread && { ...given.reread, position: placeOf(given.reread.position) },
      saga: given.saga && { ...given.saga, id: sagaIds.get(given.saga.id) ?? given.saga.id },
    };
    const same =
      library.works[renamed.id] ??
      known.find((other) =>
        other.sources.some((a) =>
          renamed.sources.some((b) => a.siteId === b.siteId && a.key === b.key),
        ),
      );
    const workId = same?.id ?? renamed.id;
    const work = same ? alignNumbers(renamed, same) : renamed;
    const twin = works[workId];
    works[workId] = twin ? mergeWork(twin, { ...work, id: workId }) : { ...work, id: workId };
  }
  return {
    ...file,
    works: alignFamilies(library, works),
    types: usedTypes(file).map((type) => ({ ...type, id: typeOf(type.id) ?? type.id })),
    sites: file.sites.map((site) => ({
      ...site,
      id: siteOf(site.id),
      typeId: typeOf(site.typeId),
    })),
    sagas: file.sagas.map((saga) => ({ ...saga, id: sagaIds.get(saga.id) ?? saga.id })),
    ignored: file.ignored.map((item) => ({ ...item, siteId: siteOf(item.siteId) })),
  };
}

export function mergeLibraries(library: Library, given: Library): Library {
  const file = alignIds(library, given);
  const removed = uniqueBy(
    [...library.removed, ...file.removed].sort((a, b) => a.at - b.at),
    (item) => item.id,
  );
  const removedAt = new Map(removed.map((item) => [item.id, item.at]));
  const works: Library["works"] = {};
  for (const workId of new Set([...Object.keys(library.works), ...Object.keys(file.works)])) {
    const mine = library.works[workId];
    const theirs = file.works[workId];
    const work = mine && theirs ? mergeWork(mine, theirs) : (mine ?? theirs);
    // A file never removes a work of this browser, even one removed elsewhere since.
    if (work && (mine || work.updatedAt > (removedAt.get(workId) ?? -1))) {
      works[workId] = work;
    }
  }
  const sites = library.sites.map((site) => {
    const other = file.sites.find((item) => item.id === site.id);
    return other
      ? {
          ...site,
          typeId: site.typeId ?? other.typeId,
          origins: [...new Set([...other.origins, ...site.origins])],
        }
      : site;
  });
  return {
    works,
    // The tabs of this browser stay first, in their order.
    types: [
      ...library.types,
      ...uniqueBy(file.types, (type) => type.id).filter(
        ({ id: typeId }) => !library.types.some((type) => type.id === typeId),
      ),
    ].slice(0, MAX_TYPES),
    tags: uniqueBy([...file.tags, ...library.tags], (tag) => tag.value),
    sagas: uniqueBy([...file.sagas, ...library.sagas], (saga) => saga.id),
    sites: uniqueBy([...file.sites, ...sites], (site) => site.id),
    ignored: uniqueBy(
      [...file.ignored, ...library.ignored],
      (item) => `${item.siteId} ${item.key}`,
    ),
    removed: removed.filter((item) => !works[item.id]),
  };
}

/** The types that a file brings: not the first ones when it does not use them. */
function usedTypes({ types, works, sites }: Library): WorkType[] {
  const used = new Set([...Object.values(works), ...sites].map((item) => item.typeId));
  return types.filter(
    ({ id: typeId }) => used.has(typeId) || !DEFAULT_TYPES.some((type) => type.id === typeId),
  );
}

function setType(library: Library, command: CommandOf<"setType">, now: number): Library {
  const { typeId } = command;
  if (typeId !== knownType(library.types, typeId)) {
    return library; // Removed meanwhile.
  }
  return command.ids.reduce(
    (next, workId) =>
      updateWork(next, workId, now, (work) => (work.typeId === typeId ? null : { typeId })),
    library,
  );
}

function removeType(library: Library, command: CommandOf<"removeType">, now: number): Library {
  const types = library.types.filter((type) => type.id !== command.id);
  if (types.length === library.types.length) {
    return library;
  }
  const typeId = knownType(types, command.to);
  const ids = Object.values(library.works).flatMap((work) =>
    work.typeId === command.id ? [work.id] : [],
  );
  const next = setType(library, { type: "setType", ids, typeId }, now);
  return {
    ...next,
    types,
    sites: next.sites.some((site) => site.typeId === command.id)
      ? next.sites.map((site) => (site.typeId === command.id ? { ...site, typeId } : site))
      : next.sites,
  };
}

function removeWorks(library: Library, workIds: readonly string[], now: number): Library {
  const works = { ...library.works };
  const removed = workIds.filter((workId) => works[workId]);
  for (const workId of removed) {
    delete works[workId];
  }
  return removed.length === 0
    ? library
    : {
        ...library,
        works,
        removed: uniqueBy(
          [...library.removed, ...removed.map((workId) => ({ id: workId, at: now }))],
          (item) => item.id,
        ),
      };
}

const editSite = (
  library: Library,
  siteId: string,
  update: (site: Library["sites"][number]) => Partial<Library["sites"][number]>,
): Library => ({
  ...library,
  sites: library.sites.map((site) => (site.id === siteId ? { ...site, ...update(site) } : site)),
});

type Handlers = {
  [T in Command["type"]]: (library: Library, command: CommandOf<T>, now: number) => Library;
};

const handlers: Handlers = {
  addWorks,
  editWork: (library, { id: workId, patch }, now) =>
    updateWork(library, workId, now, (work) => ({
      ...defined(patch),
      ...(patch.title && fold(patch.title) !== fold(work.title)
        ? { altTitles: mergeTitles({ ...work, title: patch.title }, [work.title]) }
        : {}),
    })),
  askedRating: (library, { id: workId }, now) =>
    updateWork(library, workId, now, () => ({ ratingAsked: true })),
  setState: (library, { ids: workIds, state }, now) =>
    workIds.reduce(
      (next, workId) =>
        updateWork(next, workId, now, (work) =>
          work.state === state ? null : { state, ...(state === "reading" ? {} : { reread: null }) },
        ),
      library,
    ),
  removeWorks: (library, command, now) => removeWorks(library, command.ids, now),
  linkSource: (library, { id: workId, source: given, altTitle }, now) =>
    updateWork(library, workId, now, (work) => {
      const old = work.sources.find((s) => s.siteId === given.siteId && s.key === given.key);
      const total = given.total === null ? null : toWorkNumber(given, given.total);
      return {
        sources: [
          ...work.sources.filter((item) => item !== old),
          { ...given, lastReadAt: old?.lastReadAt ?? null },
        ],
        total: total === null ? work.total : Math.max(work.total ?? 0, total),
        altTitles: mergeTitles(work, altTitle ? [altTitle] : []),
      };
    }),
  unlinkSource: (library, { id: workId, siteId, key }, now) =>
    updateWork(library, workId, now, (work) => ({
      sources: work.sources.filter((s) => s.siteId !== siteId || s.key !== key),
      position: work.position?.siteId === siteId ? null : work.position,
      reread:
        work.reread?.position?.siteId === siteId ? { ...work.reread, position: null } : work.reread,
    })),
  linkVersions: (library, { id: workId, otherId, newId }, now) =>
    linkVersions(library, workId, otherId, newId, now),
  unlinkVersion: (library, { id: workId }, now) => unlinkVersion(library, workId, now),
  addVersion,
  learnSource,
  readChapters,
  reread,
  unreadChapter: (library, { id: workId, chapter }, now) =>
    updateWork(library, workId, now, (work) => ({
      ...markUnread(work, chapter),
      state: work.state === "done" ? "reading" : work.state,
    })),
  setReadThrough: (library, { id: workId, chapter }, now) =>
    updateWork(library, workId, now, (work) => ({
      ...(work.state === "paused"
        ? { readThrough: chapter, extra: [] }
        : readingState(work, { readThrough: chapter, extra: [] })),
      position:
        work.position && work.position.chapter > maxRead({ readThrough: chapter, extra: [] })
          ? work.position
          : null,
      reread: null,
      lastReadAt: now,
    })),
  setPosition,
  setType,
  addType: (library, { id: typeId, name }) =>
    library.types.length >= MAX_TYPES ||
    library.types.some((type) => type.id === typeId) ||
    isTypeTaken(library.types, name)
      ? library
      : { ...library, types: [...library.types, { id: typeId, name }] },
  renameType: (library, { id: typeId, name }) =>
    isTypeTaken(library.types, name, typeId) ||
    !library.types.some((type) => type.id === typeId && type.name !== name)
      ? library
      : {
          ...library,
          types: library.types.map((type) => (type.id === typeId ? { ...type, name } : type)),
        },
  removeType,
  tagWorks,
  renameTag,
  deleteTags: (library, { values }, now) => {
    const tags = library.tags.filter((tag) => !values.includes(tag.value));
    const next = values.reduce((all, value) => replaceTag(all, value, null, now), library);
    return tags.length === library.tags.length ? next : { ...next, tags };
  },
  addSaga: (library, { id: sagaId, title }) =>
    library.sagas.some((saga) => saga.id === sagaId)
      ? library
      : { ...library, sagas: [...library.sagas, { id: sagaId, title }] },
  setSaga: (library, { id: workId, title, volume, newId }, now) => {
    if (!title) {
      return updateWork(library, workId, now, (work) => (work.saga ? { saga: null } : null));
    }
    const same = library.sagas.find((saga) => fold(saga.title) === fold(title));
    const saga = { id: same?.id ?? newId, volume };
    const next = updateWork(library, workId, now, (work) =>
      work.saga?.id === saga.id && work.saga.volume === volume ? null : { saga },
    );
    return same || next === library
      ? next
      : { ...next, sagas: [...next.sagas, { id: newId, title }] };
  },
  editSaga: (library, { id: sagaId, title }) => ({
    ...library,
    sagas: library.sagas.map((saga) => (saga.id === sagaId ? { ...saga, title } : saga)),
  }),
  addSite: (library, { site }, now) =>
    library.sites.some(
      (known) => known.id === site.id || known.origins.some((o) => site.origins.includes(o)),
    )
      ? library
      : { ...library, sites: [...library.sites, { ...site, addedAt: now }] },
  editSite: (library, { id: siteId, patch, selectors }) =>
    editSite(library, siteId, (site) => ({
      ...defined(patch),
      ...(selectors ? { selectors: { ...site.selectors, ...selectors } } : {}),
    })),
  addOrigin: (library, { id: siteId, origin }) =>
    editSite(library, siteId, (site) => ({
      origins: [...site.origins.filter((known) => known !== origin), origin],
    })),
  removeSite: (library, { id: siteId }) => ({
    ...library,
    sites: library.sites.filter((site) => site.id !== siteId),
  }),
  ignore: (library, { type: _type, ...item }, now) => ({
    ...library,
    ignored: uniqueBy<Ignored>(
      [...library.ignored, { ...item, at: now }],
      (known) => `${known.siteId} ${known.key}`,
    ),
  }),
  unignore: (library, { id: ignoredId }) => ({
    ...library,
    ignored: library.ignored.filter((item) => item.id !== ignoredId),
  }),
  importLibrary: (library, { library: file, mode }) =>
    mode === "replace" ? file : mergeLibraries(library, file),
};

export function applyCommand(library: Library, command: Command, now: number): Library {
  const handler = handlers[command.type] as (
    library: Library,
    command: Command,
    now: number,
  ) => Library;
  return handler(library, command, now);
}

/** What a command changed: enough to undo it without touching what happened since elsewhere. */
export const undoSchema = z.object({
  /** Previous version of each changed work; null when the command created it. */
  works: z.record(id, workSchema.nullable()),
  rest: librarySchema
    .omit({ works: true, types: true })
    .partial()
    // Not from the schema: its default would bring the first types back at each undo.
    .extend({ types: z.array(workTypeSchema).optional() }),
});
export type Undo = z.infer<typeof undoSchema>;

const REST = ["types", "tags", "sagas", "sites", "ignored", "removed"] as const;

export function undoOf(before: Library, after: Library): Undo {
  const works: Undo["works"] = {};
  for (const workId of new Set([...Object.keys(before.works), ...Object.keys(after.works)])) {
    if (before.works[workId] !== after.works[workId]) {
      works[workId] = before.works[workId] ?? null;
    }
  }
  const changed = REST.filter((key) => before[key] !== after[key]);
  return { works, rest: Object.fromEntries(changed.map((key) => [key, before[key]])) };
}

export function applyUndo(library: Library, undo: Undo): Library {
  const works = { ...library.works };
  for (const [workId, work] of Object.entries(undo.works)) {
    if (work) {
      works[workId] = work;
    } else {
      delete works[workId];
    }
  }
  return { ...library, ...defined(undo.rest), works };
}
