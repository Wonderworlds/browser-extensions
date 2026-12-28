import { fold } from "../text";
import { isAside, textOf } from "./dom";

/** Lists introduced by a label on the page of a work: "Genres: Action, Drama". */

/** More links than that are the menu of the site, not facts about a work. */
export const MAX_LINKS = 40;
const MAX_TEXT = 900;

const LABELS = "dt, th, td, b, strong, span, div, h2, h3, h4, h5, h6, p, li, label";
const INLINE = /^(?:A|SPAN|BUTTON|EM|I)$/;

const isLabel = (text: string, label: RegExp) =>
  fold(text)
    .replace(label, "")
    .replace(/[\s:：]/g, "") === "";

/** One text per item: the links, else the small elements, else the text cut at its separators. */
function itemsOf(parts: readonly Element[], text: string, label: RegExp): string[] {
  const all = parts.flatMap((part) => [part, ...part.querySelectorAll("*")]);
  const links = all.filter((element) => element.tagName === "A");
  const leaves = all.filter(
    (element) =>
      element.childElementCount === 0 && /^(?:SPAN|LI|BUTTON|DIV)$/.test(element.tagName),
  );
  const small = links.length > 0 ? links : leaves.length > 1 ? leaves : [];
  return small.length > 0
    ? small.map((element) => textOf(element, 100)).filter((item) => !isLabel(item, label))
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
    if (/[:：]$/.test(textOf(e, MAX_TEXT))) {
      break; // The next label of the same line: "Author: A Genres: B".
    }
    parts.push(e);
  }
  return parts;
}

/** The parts of the page introduced by `element`, when it starts with the label. */
function introduced(
  element: Element,
  label: RegExp,
): { name: string; parts: Element[]; text: string } | null {
  const text = textOf(element, MAX_TEXT + 1);
  const name = label.exec(fold(text))?.[0];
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
  const own = /^[:：]/.test(rest) || isLabel(textOf(element.firstElementChild, 100) || "?", label);
  return own ? { name, parts: [element], text: rest.replace(/^[:：]/, "") } : null;
}

/**
 * Texts written after a label such as "Genres" or "Author", once per name of label. `label` is
 * tried on folded texts; `clean` keeps the valid items.
 */
export function labelledItems(
  root: ParentNode,
  label: RegExp,
  clean: (texts: readonly string[]) => string[],
): string[] {
  const found = new Map<string, { size: number; items: string[] }>();
  for (const element of root.querySelectorAll(LABELS)) {
    if (element.childElementCount > MAX_LINKS || element.closest("select, a")) {
      continue;
    }
    const block = introduced(element, label);
    if (!block || isAside(element)) {
      continue;
    }
    const items = itemsOf(block.parts, block.text, label);
    const old = found.get(block.name);
    // The tightest element: a bigger one also holds the authors or the status.
    if (clean(items).length > 0 && (!old || block.text.length < old.size)) {
      found.set(block.name, { size: block.text.length, items });
    }
  }
  return [...found.values()].flatMap(({ items }) => items);
}
