import { ACTION_TEXT, BUTTON_SELECTOR, detectByMarkers, SOLD_OUT_TEXT } from "./markers";
import type { SiteStrategy } from "./types";

/** Any site: common French/English purchase markers. */
export const genericStrategy: SiteStrategy = {
  id: "generic",
  matches: () => true,
  detect(doc) {
    return detectByMarkers(doc, {
      actionSelector: BUTTON_SELECTOR,
      actionText: ACTION_TEXT,
      soldOutText: SOLD_OUT_TEXT,
    });
  },
};
