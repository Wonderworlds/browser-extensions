import { ACTION_TEXT, BUTTON_SELECTOR, detectByMarkers, SOLD_OUT_TEXT } from "./markers";
import { evaluateRule } from "./rules";
import type { SiteStrategy } from "./types";

const HOST = /(^|\.)fnacspectacles\.com$/i;

/**
 * Fnac Spectacles: each session ("séance") has a "Réserver" button; full sessions show
 * "Complet" or "Plus de places disponibles".
 * Built from public page conventions: calibrate the markers on real pages (see the tests).
 */
export const fnacSpectaclesStrategy: SiteStrategy = {
  id: "fnac-spectacles",
  matches: (url) => HOST.test(url.hostname),
  detect(doc, rule) {
    if (rule) {
      return evaluateRule(doc, rule);
    }
    return detectByMarkers(doc, {
      actionSelector: `${BUTTON_SELECTOR}, a[href*="reservation" i], a[href*="panier" i]`,
      actionText: ACTION_TEXT,
      soldOutText: SOLD_OUT_TEXT,
    });
  },
};
