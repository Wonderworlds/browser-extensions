import type { Library, Work } from "./model";
import { knownType } from "./work-types";

/** Versions of a work: the same story in other types, each with its progress. Pure functions. */

/** The other versions of a work, in the order of the types. */
export function versionsOf(library: Library, work: Work): Work[] {
  if (work.familyId === null) {
    return [];
  }
  const rank = (typeId: string | null) => {
    const index = library.types.findIndex((type) => type.id === typeId);
    return index < 0 ? library.types.length : index;
  };
  return Object.values(library.works)
    .filter((other) => other.familyId === work.familyId && other.id !== work.id)
    .toSorted((a, b) => rank(a.typeId) - rank(b.typeId) || a.createdAt - b.createdAt);
}

/** Both types are known, and differ: with the same title, it is probably another version. */
export function hasOtherType(library: Library, work: Work, typeId: string | null): boolean {
  const own = knownType(library.types, work.typeId);
  const other = knownType(library.types, typeId);
  return own !== null && other !== null && own !== other;
}

const withFamily = (
  library: Library,
  ids: ReadonlySet<string>,
  familyId: string | null,
  now: number,
): Library => ({
  ...library,
  works: Object.fromEntries(
    Object.entries(library.works).map(([id, work]) => [
      id,
      ids.has(id) && work.familyId !== familyId ? { ...work, familyId, updatedAt: now } : work,
    ]),
  ),
});

/** Links two works, with the versions that each one already has. `newId`: when none has any. */
export function linkVersions(
  library: Library,
  id: string,
  otherId: string,
  newId: string,
  now: number,
): Library {
  const work = library.works[id];
  const other = library.works[otherId];
  if (!work || !other || work === other) {
    return library;
  }
  if (work.familyId !== null && work.familyId === other.familyId) {
    return library;
  }
  const all = [work, other].flatMap((item) => [item, ...versionsOf(library, item)]);
  // The id of a version that lives alone is not reused: the others may be in another list.
  const family = [work, other].find((item) => versionsOf(library, item).length > 0)?.familyId;
  return withFamily(library, new Set(all.map((item) => item.id)), family ?? newId, now);
}

/** Takes a work away from its versions; the last one that remains is alone too. */
export function unlinkVersion(library: Library, id: string, now: number): Library {
  const work = library.works[id];
  if (!work || work.familyId === null) {
    return library;
  }
  const others = versionsOf(library, work);
  const alone = others.length === 1 ? others : [];
  return withFamily(library, new Set([work, ...alone].map((item) => item.id)), null, now);
}
