import { mergeLibraries } from "./commands";
import type { Library, Site, Work } from "./model";
import { unlinkVersion, versionsOf } from "./versions";

/** Moving works from a list to another one. Pure: the background stores both lists. */

const sitesUsedBy = (works: readonly Work[]): Set<string> =>
  new Set(works.flatMap((work) => work.sources.map((source) => source.siteId)));

export interface MovedSites {
  /** Used by no other work: they leave the list too. */
  leaving: Site[];
  /** Still followed in the list. */
  staying: Site[];
}

/** What happens to the sites of the works that leave the list. */
export function sitesOfMove(library: Library, workIds: readonly string[]): MovedSites {
  const ids = new Set(workIds);
  const works = Object.values(library.works);
  const moved = sitesUsedBy(works.filter((work) => ids.has(work.id)));
  const kept = sitesUsedBy(works.filter((work) => !ids.has(work.id)));
  const sites = library.sites.filter((site) => moved.has(site.id));
  return {
    leaving: sites.filter((site) => !kept.has(site.id)),
    staying: sites.filter((site) => kept.has(site.id)),
  };
}

/** Works to move whose versions stay behind: a link only exists inside a list. */
export function separatedVersions(library: Library, workIds: readonly string[]): Work[] {
  const ids = new Set(workIds);
  return workIds.flatMap((id) => {
    const work = library.works[id];
    return work && versionsOf(library, work).some((other) => !ids.has(other.id)) ? [work] : [];
  });
}

/** The works, with only what they need: their sites, tags and sagas. */
function extract(library: Library, works: readonly Work[]): Library {
  const sites = sitesUsedBy(works);
  const types = new Set(
    [...works, ...library.sites.filter((site) => sites.has(site.id))].map((item) => item.typeId),
  );
  const tags = new Set(works.flatMap((work) => work.tags));
  const sagas = new Set(works.flatMap((work) => (work.saga ? [work.saga.id] : [])));
  return {
    works: Object.fromEntries(works.map((work) => [work.id, work])),
    types: library.types.filter((type) => types.has(type.id)),
    sites: library.sites.filter((site) => sites.has(site.id)),
    tags: library.tags.filter((tag) => tags.has(tag.value)),
    sagas: library.sagas.filter((saga) => sagas.has(saga.id)),
    ignored: [],
    removed: [],
  };
}

/** `null` when there is nothing to move. A work that `to` already has is merged with it. */
export function moveWorks(
  source: Library,
  to: Library,
  workIds: readonly string[],
  now: number,
): { from: Library; to: Library } | null {
  const ids = new Set(workIds);
  const from = separatedVersions(source, workIds).reduce(
    (library, work) => unlinkVersion(library, work.id, now),
    source,
  );
  const works = Object.values(from.works).filter((work) => ids.has(work.id));
  if (works.length === 0) {
    return null;
  }
  const gone = new Set(works.map((work) => work.id));
  const leaving = new Set(sitesOfMove(from, workIds).leaving.map((site) => site.id));
  return {
    from: {
      ...from,
      works: Object.fromEntries(Object.entries(from.works).filter(([id]) => !gone.has(id))),
      sites: from.sites.filter((site) => !leaving.has(site.id)),
      // Importing an older file of this list must not bring them back.
      removed: [
        ...from.removed.filter(({ id }) => !gone.has(id)),
        ...[...gone].map((id) => ({ id, at: now })),
      ],
    },
    to: mergeLibraries(
      // The works may come back to a list that they left.
      { ...to, removed: to.removed.filter(({ id }) => !gone.has(id)) },
      extract(from, works),
    ),
  };
}
