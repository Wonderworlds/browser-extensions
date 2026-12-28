import type { Library, Work, WorkType } from "./model";
import { fold } from "./text";

/** Types of the works (manga, novel...). Each list has its own. Pure functions. */

/** Two types cannot be told apart by their case or their accents. */
const nameKey = (name: string) => fold(name).replace(/\s+/g, " ").trim();

export const findType = (types: readonly WorkType[], name: string): WorkType | undefined =>
  types.find((type) => nameKey(type.name) === nameKey(name));

export const isTypeTaken = (types: readonly WorkType[], name: string, exceptId?: string): boolean =>
  types.some((type) => type.id !== exceptId && nameKey(type.name) === nameKey(name));

/** The id when the type still exists: an undo can bring back a work whose type was removed. */
export const knownType = (types: readonly WorkType[], typeId: string | null): string | null =>
  types.some((type) => type.id === typeId) ? typeId : null;

/** null without a type. */
export const typeName = (types: readonly WorkType[], typeId: string | null): string | null =>
  types.find((type) => type.id === typeId)?.name ?? null;

/** Type given to the works added from a site; null when it is asked each time. */
export const typeOfSite = (library: Library, siteId: string | null): string | null =>
  knownType(library.types, library.sites.find((site) => site.id === siteId)?.typeId ?? null);

/** Number of works of each type; the key null is for the works without a type. */
export function countByType(
  types: readonly WorkType[],
  works: readonly Work[],
): ReadonlyMap<string | null, number> {
  const known = new Set<string | null>(types.map((type) => type.id));
  const counts = new Map<string | null, number>();
  for (const { typeId } of works) {
    const key = known.has(typeId) ? typeId : null;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}
