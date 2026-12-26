import { browser } from "wxt/browser";

/** Typed i18n lookup: keys come from public/_locales/en/messages.json. */
export const t = browser.i18n.getMessage;

/** Plural lookup: `one` is used for 0 and 1 in French, for 1 only in other languages. */
export function plural(count: number, one: string, other: string): string {
  const rule = new Intl.PluralRules(browser.i18n.getUILanguage() || "en").select(count);
  return rule === "one" ? one : other;
}
