import en from "../../public/_locales/en/messages.json";
import fr from "../../public/_locales/fr/messages.json";
import type { Language } from "./storage";

/**
 * Texts in the language chosen in the settings. `browser.i18n` cannot do that: it always follows
 * the browser, and is only used for the texts of the manifest.
 */

interface Message {
  message: string;
  placeholders?: Record<string, { content: string }>;
}
export type MessageKey = keyof typeof fr;
const MESSAGES: Record<Language, Record<MessageKey, Message>> = { fr, en };

let current: Language = "fr";

export const getLanguage = (): Language => current;

/** Pages use `Localized`; the background, `loadLanguage`. */
export function setLanguage(language: Language): void {
  current = language;
}

export function t(key: MessageKey, substitutions: string | readonly string[] = []): string {
  const given = [substitutions].flat();
  const { message, placeholders = {} } = MESSAGES[current][key];
  return message.replace(/\$(\w+)\$/g, (_, name: string) => {
    const content = placeholders[name.toLowerCase()]?.content ?? "";
    return given[Number(content.slice(1)) - 1] ?? "";
  });
}

/** Plural lookup: `one` is used for 0 and 1 in French, for 1 only in English. */
export function plural(count: number, one: string, other: string): string {
  return new Intl.PluralRules(current).select(count) === "one" ? one : other;
}
