import { browser } from "wxt/browser";

/** Typed i18n lookup: keys come from public/_locales/en/messages.json. */
export const t = browser.i18n.getMessage;
