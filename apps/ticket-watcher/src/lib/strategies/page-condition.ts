import { selectorFor } from "@repo/extension-kit/selector";
import type { PageCondition } from "@/lib/model";
import { compilePattern, isEnabled, readableText, result, safeQueryAll } from "./dom";
import type { Availability } from "./types";

type SelectorCondition = Extract<PageCondition, { selector: string }>;
type TextCondition = Extract<PageCondition, { kind: "text-appears" | "text-disappears" }>;
type CountCondition = Extract<PageCondition, { kind: "count-at-least" }>;

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Plain text matches case-insensitively, anywhere; `regex` uses the text as an expression. */
export function textMatcher(text: string, regex: boolean, flags = "i"): RegExp | null {
  return regex ? compilePattern(text, flags) : new RegExp(escapeRegex(text), flags);
}

function evaluateSelector(doc: Document, condition: SelectorCondition): Availability {
  const found = safeQueryAll(doc, condition.selector);
  if (found === null) {
    return result("unknown", "invalidSelector", condition.selector);
  }
  if (condition.kind === "selector-absent") {
    return found.length === 0
      ? result("available", "selectorGone", condition.selector)
      : result("unavailable", "selectorStillPresent", condition.selector);
  }
  const match = condition.kind === "selector-enabled" ? found.find(isEnabled) : found[0];
  if (match) {
    const label = match.textContent || condition.selector;
    return result("available", "selectorFound", label, selectorFor(match));
  }
  const reason = found.length > 0 ? "selectorDisabled" : "selectorMissing";
  return result("unavailable", reason, condition.selector);
}

function evaluateText(doc: Document, condition: TextCondition): Availability {
  const regex = textMatcher(condition.text, condition.regex);
  if (!regex) {
    return result("unknown", "invalidPattern", condition.text);
  }
  const match = regex.exec(readableText(doc));
  const wanted = condition.kind === "text-appears" ? match !== null : match === null;
  const state = wanted ? "available" : "unavailable";
  return match
    ? result(state, "textFound", match[0])
    : result(state, "textMissing", condition.text);
}

/**
 * The number written next to `text`: "3 places", "places : 3", "Places disponibles (3)".
 * Several mentions: the largest number wins. null when no number is next to the text.
 */
export function numberNextTo(pageText: string, text: string): number | null {
  const label = escapeRegex(text);
  const patterns = [
    new RegExp(`(\\d[\\d\\s\\u202f.]*)\\s*${label}`, "gi"),
    new RegExp(`${label}\\s*[:(=-]?\\s*(\\d[\\d\\s\\u202f.]*)`, "gi"),
  ];
  const numbers = patterns.flatMap((pattern) =>
    [...pageText.matchAll(pattern)].map((match) =>
      Number.parseInt((match[1] ?? "").replace(/[\s .]/g, ""), 10),
    ),
  );
  const valid = numbers.filter((value) => Number.isFinite(value));
  return valid.length > 0 ? Math.max(...valid) : null;
}

function evaluateCount(doc: Document, condition: CountCondition): Availability {
  const pageText = readableText(doc);
  let count: number;
  if (condition.count === "occurrences") {
    count = [...pageText.matchAll(new RegExp(escapeRegex(condition.text), "gi"))].length;
  } else {
    const value = numberNextTo(pageText, condition.text);
    if (value === null) {
      return result("unknown", "textMissing", condition.text);
    }
    count = value;
  }
  return count >= condition.min
    ? result("available", "countReached", String(count))
    : result("unavailable", "countBelow", String(count));
}

/** Evaluates a user condition on a page: it fully decides availability, whatever the site. */
export function evaluatePageCondition(doc: Document, condition: PageCondition): Availability {
  switch (condition.kind) {
    case "text-appears":
    case "text-disappears":
      return evaluateText(doc, condition);
    case "count-at-least":
      return evaluateCount(doc, condition);
    default:
      return evaluateSelector(doc, condition);
  }
}
