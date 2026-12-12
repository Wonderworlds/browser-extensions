import { browser } from "wxt/browser";
import { LANGUAGES, type Language, type LanguagePreference } from "./model";

/** One entry of a `_locales/<lang>/messages.json` file. */
export interface MessageEntry {
  message: string;
  placeholders?: Record<string, { content: string }>;
}
export type MessageCatalog = Record<string, MessageEntry>;

/**
 * Formats a message the way `chrome.i18n.getMessage` does: named placeholders
 * (`$COUNT$` → its `content`, e.g. `$1`) then positional substitutions; `$$` is a literal `$`.
 */
export function formatMessage(entry: MessageEntry, substitutions: readonly string[] = []): string {
  const named = entry.message.replace(/\$([A-Za-z0-9_@]+)\$/g, (match, name: string) => {
    const placeholder = Object.entries(entry.placeholders ?? {}).find(
      ([key]) => key.toLowerCase() === name.toLowerCase(),
    );
    return placeholder ? placeholder[1].content : match;
  });
  return named.replace(/\$(\$|[1-9])/g, (_match, token: string) =>
    token === "$" ? "$" : (substitutions[Number(token) - 1] ?? ""),
  );
}

/** The language to display for a preference: the browser's when it is "system" and supported. */
export function resolveLanguage(preference: LanguagePreference, uiLanguage: string): Language {
  if (preference !== "system") {
    return preference;
  }
  const base = uiLanguage.toLowerCase().split(/[-_]/)[0];
  return LANGUAGES.find((language) => language === base) ?? "en";
}

/**
 * Chrome always translates with the browser's language. When the user picks another one, its
 * catalog is loaded from the extension's own files and used instead.
 */
let catalog: MessageCatalog | null = null;
let loaded: LanguagePreference | null = null;
let current: Language | null = null;

/** Loads the catalog for `preference` (no-op when it is the browser's own language). */
export async function setLanguage(preference: LanguagePreference): Promise<Language> {
  const language = resolveLanguage(preference, browser.i18n.getUILanguage());
  if (preference === loaded) {
    return language; // Already loaded: checks ask for it every few seconds.
  }
  if (preference === "system") {
    catalog = null;
  } else {
    const url = browser.runtime.getURL(`/_locales/${language}/messages.json`);
    catalog = (await (await fetch(url)).json()) as MessageCatalog;
  }
  current = language;
  loaded = preference;
  return language;
}

/** Language currently displayed, for `lang` attributes and Intl formatting. */
export const currentLanguage = (): Language => {
  current ??= resolveLanguage("system", browser.i18n.getUILanguage());
  return current;
};

function translate(key: string, substitutions?: string | string[]): string {
  const entry = catalog?.[key];
  if (entry) {
    return formatMessage(
      entry,
      typeof substitutions === "string" ? [substitutions] : substitutions,
    );
  }
  return browser.i18n.getMessage(
    key as Parameters<typeof browser.i18n.getMessage>[0],
    substitutions,
  );
}

/** Typed i18n lookup: keys come from public/_locales/en/messages.json. */
export const t = translate as typeof browser.i18n.getMessage;
