import type { Tag } from "./model";
import { fold, tagValue } from "./text";

/** Recognises the user's own tags among those of a site, so that none is created twice. */

/** The same genre under its usual names, English and French. Compared by `looseKey`. */
const SAME: readonly (readonly string[])[] = [
  ["adult", "adulte"],
  ["adventure", "aventure"],
  ["boys love", "boys' love", "bl", "yaoi"],
  ["comedy", "comedie", "humour", "humor"],
  ["cooking", "cuisine"],
  ["demons", "demon"],
  ["drama", "drame"],
  ["fantasy", "fantaisie"],
  ["game", "games", "jeu", "jeux"],
  ["girls love", "girls' love", "gl", "yuri"],
  ["historical", "historique", "history", "histoire"],
  ["horror", "horreur"],
  ["magic", "magie"],
  ["martial arts", "arts martiaux"],
  ["medical", "medecine"],
  ["military", "militaire"],
  ["monsters", "monstres"],
  ["music", "musique"],
  ["mystery", "mystere"],
  ["one shot", "oneshot"],
  ["post apocalyptic", "post apocalyptique"],
  ["psychological", "psychologique"],
  ["reincarnation"],
  ["revenge", "vengeance"],
  ["school life", "vie scolaire", "school", "ecole"],
  ["science fiction", "sci fi", "sf"],
  ["slice of life", "tranche de vie"],
  ["sports", "sport"],
  ["supernatural", "surnaturel"],
  ["survival", "survie"],
  ["time travel", "voyage dans le temps"],
  ["tragedy", "tragedie"],
  ["vampires", "vampire"],
  ["video games", "jeux video"],
  ["war", "guerre"],
];

/** Without punctuation, spaces nor plural: "Sci-Fi" and "scifi", "Sports" and "sport". */
function looseKey(label: string): string {
  const key = fold(label).replace(/[^\p{L}\p{N}]+/gu, "");
  return key.length > 3 ? key.replace(/s$/, "") : key;
}

const FAMILY = new Map(
  SAME.flatMap((names) => names.map((name) => [looseKey(name), looseKey(names[0] ?? name)])),
);

const familyOf = (label: string): string => {
  const key = looseKey(label);
  return FAMILY.get(key) ?? key;
};

export interface SiteTag {
  /** Unique in the list; the value of the user's tag, or the one to create. */
  value: string;
  /** The user's own label when the tag exists. */
  label: string;
  /** Names given by the site, when they differ from the label. */
  names: string[];
  known: boolean;
}

/** Tags of a site, once each, the user's own ones first. */
export function matchTags(labels: readonly string[], tags: readonly Tag[]): SiteTag[] {
  const byValue = new Map(tags.map((tag) => [tag.value, tag]));
  const byFamily = new Map(tags.map((tag) => [familyOf(tag.label), tag]));
  const found = new Map<string, SiteTag>();
  for (const label of labels) {
    const value = tagValue(label);
    if (!value) {
      continue;
    }
    const family = familyOf(label);
    const tag = byValue.get(value) ?? byFamily.get(family);
    const id = tag ? `known ${tag.value}` : family;
    const old = found.get(id);
    const item = old ?? {
      value: tag?.value ?? value,
      label: tag?.label ?? label,
      names: [],
      known: tag !== undefined,
    };
    const isNew = tagValue(item.label) !== value && !item.names.includes(label);
    found.set(id, isNew ? { ...item, names: [...item.names, label] } : item);
  }
  return [...found.values()].toSorted((a, b) => Number(b.known) - Number(a.known));
}

/** `labels` of one work, among the tags kept by the user. */
export function keptTags(
  labels: readonly string[],
  found: readonly SiteTag[],
  picked: ReadonlySet<string>,
): SiteTag[] {
  const values = new Set(labels.map(tagValue));
  return found.filter(
    (tag) =>
      picked.has(tag.value) &&
      (values.has(tagValue(tag.label)) || tag.names.some((name) => values.has(tagValue(name)))),
  );
}
