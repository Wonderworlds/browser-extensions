import { STATE_KEYS } from "@/components/work-text";
import { t } from "@/lib/i18n";
import { findMatches } from "@/lib/match";
import {
  EMPTY_LIBRARY,
  type Library,
  type ScannedList,
  type ScannedWork,
  type Source,
  scannedListSchema,
  type Tag,
  type Work,
  workStateSchema,
} from "@/lib/model";
import { maxRead, toWorkNumber } from "@/lib/progress";
import { titleKey } from "@/lib/text";
import { hasOtherType } from "@/lib/versions";
import { typeOfSite } from "@/lib/work-types";
import { z } from "@/lib/zod";

export const SKIP = "skip";
/** Each work keeps the status that the page gives it; the others follow the name of the list. */
export const OWN = "own";

/** A list found in the page and where its works go. */
export const importListSchema = scannedListSchema.extend({
  siteId: z.string(),
  destination: z.union([workStateSchema, z.literal([SKIP, OWN])]),
});
export type ImportList = z.infer<typeof importListSchema>;

export const hasOwnStates = ({ works }: Pick<ScannedList, "works">): boolean =>
  works.some((work) => work.state !== null);

const defaultDestination = (list: ScannedList): ImportList["destination"] =>
  hasOwnStates(list) ? OWN : list.state;

/** Adds the lists of a new analysis; a list seen again is completed, its destination is kept. */
export function mergeLists(
  known: readonly ImportList[],
  scanned: readonly ScannedList[],
  siteId: string,
): ImportList[] {
  const lists = [...known];
  for (const list of scanned.filter((item) => item.works.length > 0)) {
    const index = lists.findIndex((item) => item.siteId === siteId && item.name === list.name);
    const old = lists[index];
    if (old) {
      const works = new Map([...old.works, ...list.works].map((work) => [work.key, work]));
      const next = { ...old, works: [...works.values()] };
      const untouched = old.destination === defaultDestination(old);
      lists[index] = untouched ? { ...next, destination: defaultDestination(next) } : next;
    } else {
      lists.push({ ...list, siteId, destination: defaultDestination(list) });
    }
  }
  return lists;
}

export interface ReviewItem {
  id: string;
  siteId: string;
  scanned: ScannedWork;
  state: Work["state"];
  /** Last chapter read according to the list, in the work's numbers; null when it does not say. */
  read: number | null;
  /** In the work's numbers. */
  total: number | null;
  /** Type of a new work: the one of its site. */
  typeId: string | null;
  /** The work of the library that will be updated. */
  existing: Work | null;
  /** Followed in another type with the same title: the new work is another version of it. */
  versionOf: Work | null;
  /** The site is not yet linked to `existing`. */
  link: boolean;
}

const sourceId = (siteId: string, key: string) => `${siteId} ${key}`;

function indexLibrary(library: Library) {
  const bySource = new Map<string, Work>();
  const byTitle = new Map<string, Work[]>();
  for (const work of Object.values(library.works)) {
    for (const source of work.sources) {
      bySource.set(sourceId(source.siteId, source.key), work);
    }
    for (const title of new Set([work.title, ...work.altTitles].map(titleKey))) {
      byTitle.set(title, [...(byTitle.get(title) ?? []), work]);
    }
  }
  return { bySource, byTitle };
}

/** The work of the library with this title, or the one of another type, unless neither can be. */
function matchByTitle(
  library: Library,
  candidates: readonly Work[],
  title: string,
  siteId: string,
  claimed: ReadonlySet<string>,
  typeId: string | null,
): { existing: Work | null; versionOf: Work | null } {
  // findMatches reads every title: it is only given the works that can match.
  const works = Object.fromEntries(candidates.map((work) => [work.id, work]));
  const matches = findMatches(
    { ...EMPTY_LIBRARY, works },
    { title, altTitles: [], externalIds: {} },
  ).map(({ work }) => work);
  const isOther = (work: Work) => hasOtherType(library, work, typeId);
  const existing = matches.find(
    (work) =>
      !isOther(work) &&
      !claimed.has(work.id) &&
      // Already on this site under another address: another edition with the same title.
      !work.sources.some((s) => s.siteId === siteId),
  );
  return {
    existing: existing ?? null,
    versionOf: existing ? null : (matches.find(isOther) ?? null),
  };
}

interface Destination {
  siteId: string;
  state: Work["state"];
}

function reviewItem(
  list: Destination,
  scanned: ScannedWork,
  linked: Work | null,
  { existing, versionOf }: Pick<ReviewItem, "existing" | "versionOf">,
  typeId: string | null,
): ReviewItem {
  const { siteId, state } = list;
  const source = linked?.sources.find((s) => s.siteId === siteId && s.key === scanned.key);
  const toWork = (n: number | null) =>
    n === null ? null : toWorkNumber({ offset: source?.offset ?? 0 }, n);
  return {
    id: sourceId(siteId, scanned.key),
    siteId,
    scanned,
    state,
    read: toWork(scanned.read ?? (state === "done" ? scanned.total : null)),
    total: toWork(scanned.total),
    typeId,
    existing,
    versionOf,
    link: existing !== null && linked === null,
  };
}

/** The works to import, once each: the first list that has a work decides of its state. */
function worksToImport(lists: readonly ImportList[]) {
  const works = new Map<string, { list: Destination; scanned: ScannedWork }>();
  for (const { siteId, destination, state: named, works: found } of lists) {
    if (destination === SKIP) {
      continue;
    }
    for (const scanned of found) {
      const id = sourceId(siteId, scanned.key);
      if (!works.has(id)) {
        const state = destination === OWN ? (scanned.state ?? named) : destination;
        works.set(id, { list: { siteId, state }, scanned });
      }
    }
  }
  return works;
}

/** What the import will do, work by work. */
export function buildReview(library: Library, lists: readonly ImportList[]): ReviewItem[] {
  const { bySource, byTitle } = indexLibrary(library);
  const claimed = new Set<string>();
  return [...worksToImport(lists)].map(([id, { list, scanned }]) => {
    const linked = bySource.get(id) ?? null;
    const candidates = byTitle.get(titleKey(scanned.title)) ?? [];
    const typeId = typeOfSite(library, list.siteId);
    const found = linked
      ? { existing: linked, versionOf: null }
      : matchByTitle(library, candidates, scanned.title, list.siteId, claimed, typeId);
    if (found.existing) {
      claimed.add(found.existing.id);
    }
    return reviewItem(list, scanned, linked, found, typeId);
  });
}

/** Second line of a reviewed work. `attention`: something the user should notice. */
export function reviewNote(item: ReviewItem): { text: string; attention: boolean } {
  const { existing, read, total } = item;
  if (existing) {
    const kept = maxRead(existing);
    const text =
      read !== null && read > kept
        ? t("importNoteForward", [String(read)])
        : kept > 0
          ? t("importNoteKept", [String(kept)])
          : t("importNoteKnown");
    return { text, attention: true };
  }
  const state = t(STATE_KEYS[item.state]);
  if (read === null && item.state !== "todo") {
    return { text: `${t("importNoteUnknown")} · ${state}`, attention: true };
  }
  if (item.versionOf) {
    return { text: t("importNoteVersion", [item.versionOf.title]), attention: true };
  }
  const progress = total === null ? String(read ?? 0) : `${read ?? 0} / ${total}`;
  return { text: `${progress} · ${state}`, attention: false };
}

const sourceOf = ({ scanned, siteId }: ReviewItem): Source => ({
  siteId,
  key: scanned.key,
  url: scanned.url,
  title: scanned.title,
  total: scanned.total,
  complete: false, // "Completed" is the reader's list, not what the site says of the work.
  chapters: [],
  offset: 0,
  lastReadAt: null,
});

const authorsOf = ({ scanned }: ReviewItem): string[] | null =>
  scanned.authors.length > 0 ? scanned.authors : null;

function newWork(item: ReviewItem, now: number, id: string): Work {
  const { scanned, state } = item;
  const read = item.read ?? 0;
  return {
    id,
    title: scanned.title,
    altTitles: [],
    typeId: item.typeId,
    familyId: null,
    // null: read on the page of the work, when it is opened.
    authors: authorsOf(item),
    cover: scanned.cover,
    state,
    total: scanned.total === null ? null : Math.max(scanned.total, read),
    readThrough: read,
    extra: [],
    position: null,
    reread: null,
    rating: null,
    favorite: false,
    ratingAsked: false,
    history: [],
    saga: null,
    tags: [],
    note: "",
    externalIds: {},
    sources: [sourceOf(item)],
    createdAt: now,
    updatedAt: now,
    lastReadAt: null, // Unknown: the works really read here stay first.
  };
}

function updatedWork(work: Work, item: ReviewItem, now: number): Work {
  const forward = item.read !== null && item.read > maxRead(work);
  const readThrough = forward ? (item.read ?? 0) : work.readThrough;
  return {
    ...work,
    // The user's choice is kept, except for a work that was only planned.
    state: work.state === "todo" ? item.state : work.state,
    readThrough,
    extra: forward ? [] : work.extra,
    total:
      work.total === null && item.total === null
        ? null
        : Math.max(work.total ?? 0, item.total ?? 0, readThrough),
    authors: work.authors ?? authorsOf(item),
    cover: work.cover ?? item.scanned.cover,
    sources: item.link ? [...work.sources, sourceOf(item)] : work.sources,
    updatedAt: now,
  };
}

/**
 * The works to import as a library to merge: a single command, so a single undo, that creates the
 * new works and updates the known ones without losing their history (`addWorks` would).
 */
export function importedLibrary(
  items: readonly ReviewItem[],
  now: number,
  /** Tags kept by the user for each reviewed work; the new ones join the library. */
  tagsOf: (item: ReviewItem) => readonly Tag[] = () => [],
  newId: () => string = () => crypto.randomUUID(),
): Library {
  const tags = new Map<string, Tag>();
  const works = items.map((item) => {
    const work = item.existing
      ? updatedWork(item.existing, item, now)
      : newWork(item, now, newId());
    const own = tagsOf(item);
    for (const { value, label } of own) {
      tags.set(value, { value, label });
    }
    const values = new Set([...work.tags, ...own.map((tag) => tag.value)]);
    return { ...work, tags: [...values].slice(0, 100) };
  });
  return {
    ...EMPTY_LIBRARY,
    types: [], // The ones of the works are already in the library.
    tags: [...tags.values()],
    works: withVersions(items, works, now),
  };
}

/** `works`: the one of each item. The versions already followed come along, to share their group. */
function withVersions(
  items: readonly ReviewItem[],
  works: readonly Work[],
  now: number,
): Library["works"] {
  const byId = new Map(works.map((work) => [work.id, work]));
  for (const [index, { versionOf }] of items.entries()) {
    const id = works[index]?.id;
    const work = id === undefined ? undefined : byId.get(id);
    if (!work || !versionOf) {
      continue;
    }
    const known = byId.get(versionOf.id) ?? versionOf;
    const familyId = known.familyId ?? work.id;
    byId.set(known.id, { ...known, familyId, updatedAt: now });
    byId.set(work.id, { ...work, familyId });
  }
  return Object.fromEntries(byId);
}
