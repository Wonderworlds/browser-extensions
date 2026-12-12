import { ACTION_TEXT, BUTTON_SELECTOR, detectByMarkers, SOLD_OUT_TEXT } from "./markers";
import { evaluateRule } from "./rules";
import type { SiteStrategy } from "./types";

/** Any site: the user's rule if there is one, else common French/English purchase markers. */
export const genericStrategy: SiteStrategy = {
  id: "generic",
  matches: () => true,
  detect(doc, rule) {
    if (rule) {
      return evaluateRule(doc, rule);
    }
    return detectByMarkers(doc, {
      actionSelector: BUTTON_SELECTOR,
      actionText: ACTION_TEXT,
      soldOutText: SOLD_OUT_TEXT,
    });
  },
};
