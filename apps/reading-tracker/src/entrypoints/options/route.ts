import type { Library } from "@/lib/model";
import { countByType, knownType } from "@/lib/work-types";

/**
 * The page is in its address: links of the panel, "back" and reload all lead to it.
 * "#library/manga": the works of a type. "#tags/manga": the same, with the pane of the tags.
 */

const SECTIONS = ["library", "settings", "tags"] as const;
type Section = (typeof SECTIONS)[number];

/** Tabs that are not a type. */
export const ALL_TYPES = "all";
export const UNTYPED = "untyped";

export interface Route {
  section: Section;
  /** Id of a type, or one of the two above. It may not exist (any more). */
  tab: string;
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export function parseRoute(hash: string): Route {
  const [name = "", tab = ""] = hash.replace(/^#/, "").split("/");
  return {
    section: SECTIONS.find((section) => section === name) ?? "library",
    tab: decode(tab) || ALL_TYPES,
  };
}

export const hrefOf = (section: Section, tab: string = ALL_TYPES): string =>
  tab === ALL_TYPES ? `#${section}` : `#${section}/${encodeURIComponent(tab)}`;

/** The tab to show: all the works when the one asked does not exist in this list. */
export function openTab(library: Library, tab: string): string {
  if (tab === UNTYPED) {
    const counts = countByType(library.types, Object.values(library.works));
    return counts.has(null) ? UNTYPED : ALL_TYPES;
  }
  return knownType(library.types, tab) ?? ALL_TYPES;
}
