import { fold } from "../text";
import { isAside, textOf } from "./dom";
import { labelledItems, MAX_LINKS } from "./labels";

/** Genres, tags and themes written on the page of a work. */

const MAX_TAGS = 60;

const LABEL =
  /^(?:genres?(?: ?\(s\))?|tags?(?: ?\(s\))?|themes?|categor(?:y|ies?)|demographics?|demographie)(?![\p{L}])/u;
const TAG_LINK =
  /[/?&](?:manga-|comic-|novel-|webtoon-)?(?:genres?|tags?|themes?|category|categories|categorie)(?:\[\])?[/=][^/?&=]+\/?$/i;
const NOISE =
  /^(?:(?:show|see|read|view|load) (?:more|all|less)|more|all|voir (?:plus|tout|moins)|n\/?a|none|unknown|updating|add tags?)$/;

/** "#Slice of Life (120)" -> "Slice of Life"; null when it cannot be a tag. */
function cleanTag(text: string): string | null {
  let label = text
    .replace(/\s+/g, " ")
    .replace(/^[\s#,;:•·|/-]+|[\s,;:•·|/-]+$/g, "")
    .replace(/\s*\(\d[\d\s.,]*[km]?\)$/i, "");
  if (/^[a-z]+(?:-[a-z]+){2,}$/.test(label)) {
    label = label.replaceAll("-", " "); // An address: "slice-of-life".
  }
  const ok = label.length >= 2 && label.length <= 40 && /\p{L}/u.test(label);
  return ok && !NOISE.test(fold(label)) ? label.charAt(0).toUpperCase() + label.slice(1) : null;
}

export function cleanTags(texts: readonly string[]): string[] {
  const found = new Map<string, string>();
  for (const text of texts) {
    const label = cleanTag(text);
    if (label && !found.has(fold(label))) {
      found.set(fold(label), label);
    }
  }
  return [...found.values()].slice(0, MAX_TAGS);
}

function linkedTags(doc: Document): string[] {
  const links = [...doc.querySelectorAll("a[href]")].filter(
    (link) => TAG_LINK.test(link.getAttribute("href") ?? "") && !isAside(link),
  );
  return links.length > MAX_LINKS ? [] : links.map((link) => textOf(link, 100));
}

/** Tags of the work described by the page. */
export function pageTags(doc: Document): string[] {
  const labelled = labelledItems(doc, LABEL, cleanTags);
  return cleanTags(labelled.length > 0 ? labelled : linkedTags(doc));
}
