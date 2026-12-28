import { selectorFor } from "@repo/extension-kit/selector";
import { isEnabled, normalizeSpace, safeQueryAll } from "../strategies/dom";
import { BUTTON_SELECTOR } from "../strategies/markers";

/**
 * A page as a list of text blocks, the unit the fast refresh compares. Pure DOM reading, run
 * in the watched tab after each reload.
 */

/** One readable block: a paragraph, a list item, a cell, a button… */
export interface Block {
  /** Text as shown (trimmed, capped). */
  text: string;
  /** Normalized text with numbers replaced by "#": stable across counter changes. */
  shape: string;
  /** Inside a button or link the user could click right now. */
  clickable: boolean;
  /** Inside a button or link at all (enabled or not). */
  control: boolean;
  /** Structural position, to find it again and to highlight it. */
  slot: string;
}

export interface Snapshot {
  blocks: Block[];
  /** Readable characters in all blocks. */
  chars: number;
}

export const MAX_BLOCKS = 2_000;
export const MAX_BLOCK_CHARS = 200;

const NON_TEXT = "script, style, noscript, template, svg";
const BLOCK =
  "p, li, td, th, dt, dd, h1, h2, h3, h4, h5, h6, button, a, label, option, summary, caption, figcaption, blockquote, [role=button], div, section, article, header, footer, nav, aside, form, fieldset, dialog, main, body";
const CONTROL = `${BUTTON_SELECTOR}, a[href]`;

/**
 * Text normalized for comparison: lowercase, spaces collapsed, and what changes on every load
 * without meaning anything replaced by tokens (clock times, relative times, long ids).
 */
export function normalize(text: string): string {
  return normalizeSpace(text)
    .toLowerCase()
    .replace(/\b\d{1,2}[:h]\d{2}([:]\d{2})?\b/g, "#time")
    .replace(
      /\b(il y a|ago|dans)\s+\d+\s*(s|sec|secondes?|seconds?|min|minutes?|h|heures?|hours?|j|jours?|days?)\b/g,
      "#ago",
    )
    .replace(/\b\d+\s*(s|sec|secondes?|seconds?|min|minutes?)\s+(ago|restantes?|left)\b/g, "#ago")
    .replace(/\b[0-9a-f]{8,}(-[0-9a-f]{4,})*\b/g, "#id");
}

/** Numbers become "#" and plurals are dropped: "0 place" and "3 places" have the same shape. */
export const shapeOf = (normalized: string) =>
  normalized.replace(/\d+([.,\s\u202f]\d+)*/g, "#").replace(/([a-zà-ÿ])[sx]\b/g, "$1");

/** Numbers of a block, in order ("1 200" counts as one). */
export function numbersOf(text: string): number[] {
  return [...normalize(text).matchAll(/\d+(?:[\s .]\d{3})*/g)].map((match) =>
    Number(match[0].replace(/[\s .]/g, "")),
  );
}

function controlOf(element: Element): Element | null {
  return element.closest(CONTROL);
}

/** Collects text nodes under `root` and groups them by their nearest block element. */
function collect(root: Element, groups: Map<Element, string[]>): void {
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    const text = node.textContent?.trim();
    if (!parent || !text || parent.closest(NON_TEXT)) {
      continue;
    }
    const block = parent.closest(BLOCK) ?? root;
    const parts = groups.get(block) ?? [];
    parts.push(text);
    groups.set(block, parts);
  }
  for (const input of root.querySelectorAll<HTMLInputElement>(
    'input[type="submit"], input[type="button"]',
  )) {
    if (input.value.trim()) {
      groups.set(input, [input.value.trim()]);
    }
  }
}

function toBlock(element: Element, parts: string[]): Block {
  const text = normalizeSpace(parts.join(" ")).slice(0, MAX_BLOCK_CHARS);
  const control = controlOf(element);
  return {
    text,
    shape: shapeOf(normalize(text)),
    clickable: control !== null && isEnabled(control),
    control: control !== null,
    slot: selectorFor(control ?? element),
  };
}

/**
 * Blocks of the page, or of the elements matching `zone` (null when `zone` is not valid CSS;
 * a zone matching nothing gives an empty snapshot).
 */
export function takeSnapshot(doc: Document, zone: string | null): Snapshot | null {
  const roots = zone ? safeQueryAll(doc, zone) : doc.body ? [doc.body] : [];
  if (roots === null) {
    return null;
  }
  const groups = new Map<Element, string[]>();
  for (const root of roots) {
    collect(root, groups);
  }
  const blocks = [...groups]
    .slice(0, MAX_BLOCKS)
    .map(([element, parts]) => toBlock(element, parts));
  return { blocks, chars: blocks.reduce((sum, block) => sum + block.text.length, 0) };
}
