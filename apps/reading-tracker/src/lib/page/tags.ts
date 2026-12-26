import { fold } from "../text";
import { isAside, textOf } from "./dom";

/** Genres, tags and themes written on the page of a work. */

const MAX_TAGS = 60;
/** More links than that are the menu of the site, not the tags of a work. */
const MAX_LINKS = 40;
const MAX_TEXT = 900;

const LABELS = "dt, th, td, b, strong, span, div, h2, h3, h4, h5, h6, p, li, label";
const LABEL =
  /^(?:genres?(?: ?\(s\))?|tags?(?: ?\(s\))?|themes?|categor(?:y|ies?)|demographics?|demographie)(?![\p{L}])/u;
const TAG_LINK =
  /[/?&](?:manga-|comic-|novel-|webtoon-)?(?:genres?|tags?|themes?|category|categories|categorie)(?:\[\])?[/=][^/?&=]+\/?$/i;
const NOISE =
  /^(?:(?:show|see|read|view|load) (?:more|all|less)|more|all|voir (?:plus|tout|moins)|n\/?a|none|unknown|updating|add tags?)$/;
const INLINE = /^(?:A|SPAN|BUTTON|EM|I)$/;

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

const isLabel = (text: string) =>
  fold(text)
    .replace(LABEL, "")
    .replace(/[\s:：]/g, "") === "";

/** One text per tag: the links, else the small elements, else the text cut at its separators. */
function itemsOf(parts: readonly Element[], text: string): string[] {
  const all = parts.flatMap((part) => [part, ...part.querySelectorAll("*")]);
  const links = all.filter((element) => element.tagName === "A");
  const leaves = all.filter(
    (element) =>
      element.childElementCount === 0 && /^(?:SPAN|LI|BUTTON|DIV)$/.test(element.tagName),
  );
  const small = links.length > 0 ? links : leaves.length > 1 ? leaves : [];
  return small.length > 0
    ? small.map((element) => textOf(element, 100)).filter((item) => !isLabel(item))
    : text.split(/[,;|•·/\n]/);
}

/** What follows a label that stands alone: the elements beside it, or the block after it. */
function partsAfter(label: Element): Element[] {
  const first = label.nextElementSibling;
  if (!first || !INLINE.test(first.tagName)) {
    return first ? [first] : [];
  }
  const parts: Element[] = [];
  for (let e: Element | null = first; e && INLINE.test(e.tagName); e = e.nextElementSibling) {
    parts.push(e);
  }
  return parts;
}

/** The parts of the page introduced by `element`, when it starts with "Genres". */
function introduced(element: Element): { name: string; parts: Element[]; text: string } | null {
  const text = textOf(element, MAX_TEXT + 1);
  const name = LABEL.exec(fold(text))?.[0];
  if (!name || text.length > MAX_TEXT) {
    return null;
  }
  const rest = text.slice(name.length).trim();
  if (rest.replace(/^[:：]/, "").trim() === "") {
    const parts = partsAfter(element);
    const after = parts.map((part) => textOf(part, MAX_TEXT + 1)).join(", ");
    return after && after.length <= MAX_TEXT ? { name, parts, text: after } : null;
  }
  // "Theme park" is not a label: a colon, or an element of its own, must separate it.
  const own = /^[:：]/.test(rest) || isLabel(textOf(element.firstElementChild, 100) || "?");
  return own ? { name, parts: [element], text: rest.replace(/^[:：]/, "") } : null;
}

function labelledTags(doc: Document): string[] {
  const found = new Map<string, { size: number; items: string[] }>();
  for (const element of doc.querySelectorAll(LABELS)) {
    if (element.childElementCount > MAX_LINKS || element.closest("select, a")) {
      continue;
    }
    const block = introduced(element);
    if (!block || isAside(element)) {
      continue;
    }
    const items = itemsOf(block.parts, block.text);
    const old = found.get(block.name);
    // The tightest element: a bigger one also holds the authors or the status.
    if (cleanTags(items).length > 0 && (!old || block.text.length < old.size)) {
      found.set(block.name, { size: block.text.length, items });
    }
  }
  return [...found.values()].flatMap(({ items }) => items);
}

function linkedTags(doc: Document): string[] {
  const links = [...doc.querySelectorAll("a[href]")].filter(
    (link) => TAG_LINK.test(link.getAttribute("href") ?? "") && !isAside(link),
  );
  return links.length > MAX_LINKS ? [] : links.map((link) => textOf(link, 100));
}

/** Tags of the work described by the page. */
export function pageTags(doc: Document): string[] {
  const labelled = labelledTags(doc);
  return cleanTags(labelled.length > 0 ? labelled : linkedTags(doc));
}
