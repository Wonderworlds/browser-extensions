import type { ReasonCode } from "@/lib/model";
import type { Availability } from "./types";

const NON_TEXT = "script, style, noscript, template, svg";
const MAX_SUMMARY = 120;

/**
 * Text a user could read in the document: scripts and styles are left out, and text nodes
 * are joined with spaces so neighbouring blocks never glue words together.
 */
export function readableText(doc: Document): string {
  const body = doc.body;
  if (!body) {
    return "";
  }
  const parts: string[] = [];
  const walker = doc.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.parentElement?.closest(NON_TEXT)) {
      parts.push(node.textContent ?? "");
    }
  }
  return normalizeSpace(parts.join(" "));
}

export function normalizeSpace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function truncate(text: string, max = MAX_SUMMARY): string {
  const clean = normalizeSpace(text);
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

const DISABLED_CLASS =
  /(^|[\s_-])(disabled|sold-?out|unavailable|inactive|epuise|complet)([\s_-]|$)/i;

/** Whether an element can be clicked: not disabled natively, by ARIA, or by an obvious class. */
export function isEnabled(element: Element): boolean {
  if (element.hasAttribute("disabled") || element.getAttribute("aria-disabled") === "true") {
    return false;
  }
  if (element.closest("fieldset[disabled]")) {
    return false;
  }
  const className = element.getAttribute("class") ?? "";
  return !DISABLED_CLASS.test(className);
}

/** Selects `selector` in `doc`, returning an empty list instead of throwing on invalid CSS. */
export function safeQueryAll(doc: Document, selector: string): Element[] | null {
  try {
    return [...doc.querySelectorAll(selector)];
  } catch {
    return null;
  }
}

/** A selector that finds `element` again in a later copy of the same page. */
export function selectorFor(element: Element): string {
  const parts: string[] = [];
  let current: Element | null = element;
  while (current && current.tagName !== "BODY" && current.tagName !== "HTML") {
    if (current.id && /^[A-Za-z][\w-]*$/.test(current.id)) {
      parts.unshift(`#${current.id}`);
      break;
    }
    const tag = current.tagName.toLowerCase();
    const parent: Element | null = current.parentElement;
    if (!parent) {
      parts.unshift(tag);
      break;
    }
    const sameTag = [...parent.children].filter((child) => child.tagName === current?.tagName);
    const index = sameTag.indexOf(current) + 1;
    parts.unshift(sameTag.length > 1 ? `${tag}:nth-of-type(${index})` : tag);
    current = parent;
  }
  return parts.join(" > ");
}

/** Compiles a user pattern case-insensitively; null when it is not a valid regular expression. */
export function compilePattern(pattern: string, flags = "i"): RegExp | null {
  try {
    return new RegExp(pattern, flags);
  } catch {
    return null;
  }
}

export const result = (
  state: Availability["state"],
  reason: ReasonCode,
  detail = "",
  selector: string | null = null,
): Availability => ({ state, reason, detail: truncate(detail), selector });
