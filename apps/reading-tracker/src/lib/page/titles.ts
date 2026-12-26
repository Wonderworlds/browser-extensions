import { fold, titleKey } from "../text";
import { CHAPTER_WORD } from "./numbers";

/** Finds the title of the work in texts such as "X - Chapter 12 - Site name". */

const SEPARATOR =
  /\s+[-–—|»«:•·~]+\s+|\s*[|»•]\s*|:\s+(?=(?:chapter|chapitre|episode|épisode)\s)/iu;
const CHAPTER_PART = new RegExp(
  String.raw`^(?:(?:volume|vol|tome|season|saison|s)\.?\s*\d+[\s,.:-]*)?${CHAPTER_WORD}\s*[.:#-]?\s*(?:n\s?[°o]\s*)?\d`,
  "i",
);
const CHAPTER_INSIDE = new RegExp(
  String.raw`[\s,:([-]+(?:(?:volume|vol|tome)\.?\s*\d+[\s,.:-]*)?${CHAPTER_WORD}\s*[.:#-]?\s*(?:n\s?[°o]\s*)?\d.*$`,
  "i",
);
const VOLUME_PART = /^(?:volume|vol|tome)\.?\s*\d+$/i;
const KINDS =
  "(?:manga|manhwa|manhua|comics?|webtoons?|novels?|light novels?|chapters?|scans?|bd|romans?)";
const GENERIC = new RegExp(
  String.raw`^(?:(?:read|lire|lecture|free|online|en ligne|gratuit(?:ement)?|for|all|latest|the|de|in|en|english|francais|high|quality|hd|vf|raws?|official|home|accueil|info|details?|back|retour|next|previous|suivant|precedent|list|start reading|continue|page \d+(?: ?/ ?\d+)?|${KINDS}|&|,|-)\s*)+$`,
  "i",
);
const TRAILING = new RegExp(
  String.raw`[\s,(-]+(?:read\s+)?(?:${KINDS}\s+)?(?:(?:read\s+)?online(?:\s+(?:for\s+)?free)?|free online|en ligne(?:\s+gratuit(?:ement)?)?|scans?(?:\s+(?:vf|fr))|vostfr)[)\s]*$`,
  "i",
);
const LEADING = new RegExp(String.raw`^(?:read|lire|lecture(?: de)?)\s+(?:${KINDS}\s+)?`, "i");

export interface SiteNames {
  /** "og:site_name". */
  name: string | null;
  host: string;
}

const compact = (text: string) => titleKey(text).replaceAll(" ", "");

function isSiteName(part: string, site: SiteNames): boolean {
  const value = compact(part);
  if (value === "") {
    return false;
  }
  const label = compact(site.host.replace(/^www\./, "").replace(/\.[^.]+$/, ""));
  return (
    value === compact(site.name ?? "") ||
    value === compact(site.host.replace(/^www\./, "")) ||
    (label.length >= 3 && value === label)
  );
}

function trimWords(part: string): string {
  const inside = part.replace(CHAPTER_INSIDE, "");
  const short = inside.replace(TRAILING, "");
  // "Read My Mind" is a title, "Read My Mind Online" is not.
  const wrapped = short !== inside || inside !== part;
  return (wrapped ? short.replace(LEADING, "") : short).replace(/[\s,:–—-]+$/u, "").trim();
}

/** The title of a work in `raw`, or null when it only has a chapter, a site name, "Read online". */
export function cleanTitle(raw: string | null | undefined, site: SiteNames): string | null {
  const text = (raw ?? "").replace(/\s+/g, " ").trim();
  if (!text || text.length > 600) {
    return null;
  }
  const useful = (part: string) =>
    part !== "" &&
    !isSiteName(part, site) &&
    !GENERIC.test(fold(part)) &&
    !VOLUME_PART.test(part) &&
    !CHAPTER_PART.test(fold(part));
  const parts = text.split(SEPARATOR).map((part) => part.trim());
  const chapterAt = parts.findIndex((part) => CHAPTER_PART.test(fold(part)));
  const before = (chapterAt < 0 ? parts : parts.slice(0, chapterAt)).map(trimWords).filter(useful);
  // "Chapter 12 - X - Site": the work comes after.
  const after =
    chapterAt < 0
      ? []
      : parts
          .slice(chapterAt + 1)
          .map(trimWords)
          .filter(useful);
  const title = before.length > 0 ? before.join(" - ") : (after[0] ?? "");
  return title.slice(0, 500) || null;
}

/** Part of the words of the slug found in the title, from 0 to 1. */
export function slugScore(title: string, key: string | null): number {
  const words = titleKey(title).split(" ").filter(Boolean);
  const slug = new Set(titleKey((key ?? "").split("/").at(-1) ?? "").split(" "));
  if (words.length === 0) {
    return 0;
  }
  return words.filter((word) => slug.has(word)).length / words.length;
}

/**
 * The first candidate (surest first), unless a later one clearly fits the address better: in a
 * page that changes without loading, some texts can still be those of the previous work.
 */
export function pickTitle(
  candidates: readonly (string | null)[],
  key: string | null,
): string | null {
  const titles = candidates.filter((title) => title !== null);
  const [first] = titles;
  if (first === undefined || slugScore(first, key) >= 0.5) {
    return first ?? null;
  }
  return titles.find((title) => slugScore(title, key) >= 0.6) ?? first;
}
