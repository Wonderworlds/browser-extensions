import { ACTION_TEXT, BUTTON_SELECTOR, detectByMarkers, SOLD_OUT_TEXT } from "./markers";
import { evaluateRule } from "./rules";
import type { SiteStrategy } from "./types";

const HOST = /(^|\.)ticketmaster\.(fr|com|co\.uk|de|es|it|be|nl|ch|at|ie|com\.au|ca)$/i;

/**
 * Ticketmaster: offers are listed as buttons ("Réserver", "Choisir mes places") and
 * sold-out dates carry "Complet" / "Aucune place disponible" or a waiting-list button.
 * Built from public page conventions: calibrate the markers on real pages (see the tests).
 */
export const ticketmasterStrategy: SiteStrategy = {
  id: "ticketmaster",
  matches: (url) => HOST.test(url.hostname),
  detect(doc, rule) {
    if (rule) {
      return evaluateRule(doc, rule);
    }
    return detectByMarkers(doc, {
      actionSelector: `${BUTTON_SELECTOR}, [data-testid*="buy" i], [data-testid*="ticket" i] button`,
      actionText: ACTION_TEXT,
      soldOutText: new RegExp(`${SOLD_OUT_TEXT.source}|liste d'attente|waiting list`, "i"),
    });
  },
};
