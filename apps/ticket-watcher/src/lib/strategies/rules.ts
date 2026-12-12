import type { Rule } from "@/lib/model";
import { compilePattern, isEnabled, readableText, result, safeQueryAll, selectorFor } from "./dom";
import type { Availability } from "./types";

type SelectorRule = Extract<Rule, { selector: string }>;
type TextRule = Extract<Rule, { pattern: string }>;

function evaluateSelectorRule(doc: Document, rule: SelectorRule): Availability {
  const found = safeQueryAll(doc, rule.selector);
  if (found === null) {
    return result("unknown", "invalidSelector", rule.selector);
  }
  if (rule.kind === "selector-absent") {
    return found.length === 0
      ? result("available", "selectorGone", rule.selector)
      : result("unavailable", "selectorStillPresent", rule.selector);
  }
  const match = rule.kind === "selector-enabled" ? found.find(isEnabled) : found[0];
  if (match) {
    return result(
      "available",
      "selectorFound",
      match.textContent || rule.selector,
      selectorFor(match),
    );
  }
  const reason = found.length > 0 ? "selectorDisabled" : "selectorMissing";
  return result("unavailable", reason, rule.selector);
}

function evaluateTextRule(doc: Document, rule: TextRule): Availability {
  const regex = compilePattern(rule.pattern);
  if (!regex) {
    return result("unknown", "invalidPattern", rule.pattern);
  }
  const match = regex.exec(readableText(doc));
  const available = rule.kind === "text-present" ? match !== null : match === null;
  return match
    ? result(available ? "available" : "unavailable", "textFound", match[0])
    : result(available ? "available" : "unavailable", "textMissing", rule.pattern);
}

/** Evaluates a user rule: it fully decides availability, whatever the site. */
export function evaluateRule(doc: Document, rule: Rule): Availability {
  return "selector" in rule ? evaluateSelectorRule(doc, rule) : evaluateTextRule(doc, rule);
}
