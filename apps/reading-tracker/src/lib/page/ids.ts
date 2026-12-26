/**
 * Identifiers of works in public databases. They link works between sites without asking the
 * user: only exact addresses are accepted.
 */
const SERVICES: readonly [name: string, address: RegExp][] = [
  ["anilist", /^https?:\/\/(?:www\.)?anilist\.co\/manga\/(\d+)/],
  ["myanimelist", /^https?:\/\/(?:www\.)?myanimelist\.net\/manga\/(\d+)/],
  ["mangaupdates", /^https?:\/\/(?:www\.)?mangaupdates\.com\/series(?:\/|\.html\?id=)([a-z0-9]+)/i],
  ["mangadex", /^https?:\/\/(?:www\.)?mangadex\.org\/(?:title|manga)\/([\da-f-]{36})/i],
  ["mangabaka", /^https?:\/\/(?:www\.)?mangabaka\.(?:org|dev)\/(\d+)/],
  ["novelupdates", /^https?:\/\/(?:www\.)?novelupdates\.com\/series\/([\w-]+)/i],
  ["kitsu", /^https?:\/\/(?:www\.)?kitsu\.(?:io|app)\/manga\/([\w-]+)/i],
  ["animeplanet", /^https?:\/\/(?:www\.)?anime-planet\.com\/manga\/([\w-]+)/i],
];

function externalId(url: string): [name: string, id: string] | null {
  for (const [name, address] of SERVICES) {
    const id = address.exec(url)?.[1];
    if (id) {
      return [name, id.toLowerCase().slice(0, 200)];
    }
  }
  return null;
}

/** Two different works on the same service: nothing says which is the right one, none is kept. */
export function externalIds(urls: Iterable<string>): Record<string, string> {
  const found = new Map<string, Set<string>>();
  for (const url of urls) {
    const [name, id] = externalId(url) ?? [];
    if (name && id) {
      found.set(name, (found.get(name) ?? new Set()).add(id));
    }
  }
  return Object.fromEntries(
    [...found].flatMap(([name, ids]) => (ids.size === 1 ? [[name, [...ids][0] ?? ""]] : [])),
  );
}
