import { browser } from "wxt/browser";
import messages from "../../public/_locales/fr/messages.json";

/**
 * Tests only: French texts for `browser.i18n`, which the fake browser does not provide. Import it
 * before the components, because `t` is read when lib/i18n is loaded.
 */
interface Message {
  message: string;
  placeholders?: Record<string, { content: string }>;
}
const all: Record<string, Message> = messages;

function getMessage(key: string, substitutions: string | string[] = []): string {
  const given = [substitutions].flat();
  const { message = "", placeholders = {} } = all[key] ?? {};
  return message.replace(/\$(\w+)\$/g, (_, name: string) => {
    const content = placeholders[name.toLowerCase()]?.content ?? "";
    return given[Number(content.slice(1)) - 1] ?? "";
  });
}

Object.assign(browser.i18n, { getMessage, getUILanguage: () => "fr" });
