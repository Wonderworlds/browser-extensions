import { MAX_AUTHORS } from "../model";
import { fold } from "../text";
import { labelledItems } from "./labels";

/** Authors and artists written on the page of a work. */

const ROLE =
  "(?:authors?|auteurs?|auteures?|autrices?|artists?|artistes?|writers?|creators?|mangakas?|" +
  "illustrators?|illustrateurs?|illustratrices?|scenaristes?|dessinateurs?|dessinatrices?)";
export const AUTHOR_LABEL = new RegExp(
  `^(?:${ROLE}(?: ?\\(s\\))?(?: ?(?:&|/|,|and|et) ?${ROLE}(?: ?\\(s\\))?)?|written by|ecrit par)(?!\\p{L})`,
  "u",
);
/** "Someone (Story & Art)", "Someone (12)": what the person did, or a number of works. */
const DETAIL =
  /\s*\((?:\d[\d\s.,]*|[^)]*\b(?:story|art|author|artist|writer|illustrat\w*|auteur|dessin\w*|sc[eé]nari\w*)\b[^)]*)\)$/i;
const NOISE =
  /^(?:unknown.*|inconnue?s?|anonymous|anonyme|updating.*|n\/?a|none|null|tba|admin|add (?:authors?|artists?)|(?:show|see|view|voir) .*)$/;
const NOT_A_NAME = /https?:|www\.|@/i;
const MAX_WORDS = 8;

/** Names in the order of the site, each one once. */
export function cleanAuthors(texts: readonly string[]): string[] {
  const found = new Map<string, string>();
  const parts = texts.flatMap((item) =>
    item
      .trim()
      .replace(DETAIL, "")
      .split(/[;|\n]|\s&\s/),
  );
  for (const text of parts) {
    const name = text
      .replace(/\s+/g, " ")
      .replace(/^[\s,:：•·|/-]+|[\s,:：•·|/-]+$/g, "")
      .replace(DETAIL, "");
    const ok =
      name.length >= 2 &&
      name.length <= 100 &&
      /\p{L}/u.test(name) &&
      name.split(" ").length <= MAX_WORDS &&
      !NOT_A_NAME.test(name) &&
      !NOISE.test(fold(name)) &&
      !new RegExp(`^${ROLE}$`).test(fold(name));
    if (ok && !found.has(fold(name))) {
      found.set(fold(name), name);
    }
  }
  return [...found.values()].slice(0, MAX_AUTHORS);
}

/** Authors, then artists: often the same person. */
export const pageAuthors = (doc: Document): string[] =>
  cleanAuthors(labelledItems(doc, AUTHOR_LABEL, cleanAuthors));
