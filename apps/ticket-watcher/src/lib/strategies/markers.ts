import { selectorFor } from "@repo/extension-kit/selector";
import { isEnabled, readableText, result, safeQueryAll } from "./dom";
import type { Availability } from "./types";

/** What a site shows when tickets are on sale, and when they are not. */
export interface MarkerProfile {
  /** Clickable elements that may start a purchase. */
  actionSelector: string;
  /** Text of such an element when it starts a purchase. */
  actionText: RegExp;
  /** Text of the page when nothing is on sale. */
  soldOutText: RegExp;
}

/** Purchase-starting buttons in French and English. */
export const ACTION_TEXT =
  /\b(réserver|reserver|acheter|ajouter au panier|choisir (mes|des|vos) places?|sélectionner|book now|buy tickets?|get tickets?|find tickets|add to (cart|basket))\b/i;

export const SOLD_OUT_TEXT =
  /(\bcomplet\b|\bépuisé(e|es|s)?\b|aucune? (place|billet|disponibilité)s?( n'est)? disponibles?|plus de (places?|billets?) disponibles?|\bsold[ -]?out\b|no tickets? (are )?available|currently unavailable)/i;

/** Buttons only: links ("Acheter une carte cadeau" in a menu) would give false alarms. */
export const BUTTON_SELECTOR =
  'button, input[type="submit"], input[type="button"], [role="button"]';

/**
 * Reads availability from a site's markers:
 * an enabled purchase button wins; otherwise sold-out text or a disabled button means
 * unavailable; otherwise the page gives no signal.
 */
export function detectByMarkers(doc: Document, profile: MarkerProfile): Availability {
  const candidates = (safeQueryAll(doc, profile.actionSelector) ?? []).filter((element) =>
    profile.actionText.test(labelOf(element)),
  );
  const enabled = candidates.find(isEnabled);
  if (enabled) {
    return result("available", "actionEnabled", labelOf(enabled), selectorFor(enabled));
  }
  const soldOut = profile.soldOutText.exec(readableText(doc));
  if (soldOut) {
    return result("unavailable", "soldOutText", soldOut[0]);
  }
  const disabled = candidates[0];
  if (disabled) {
    return result("unavailable", "actionDisabled", labelOf(disabled));
  }
  return result("unknown", "noSignal");
}

function labelOf(element: Element): string {
  const value = element instanceof HTMLInputElement ? element.value : "";
  return (element.getAttribute("aria-label") || value || element.textContent || "").trim();
}
