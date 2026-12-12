import { browser } from "wxt/browser";
import { MAX_WATCHERS, type Watcher, type WatcherStatus } from "./model";

export { MAX_WATCHERS };

/** UI language, for Intl formatting. */
export const locale = (): string => browser.i18n.getUILanguage();

const STATUS_ORDER: Record<WatcherStatus, number> = {
  available: 0,
  blocked: 1,
  running: 2,
  paused: 3,
};

/** Alerts first, then active watchers, then paused ones; oldest first inside a group. */
export function sortWatchers(list: readonly Watcher[]): Watcher[] {
  return [...list].sort(
    (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.createdAt - b.createdAt,
  );
}

/**
 * Host permission pattern for a page's site. Ports are left out: Chrome match patterns
 * without a port cover every port.
 */
export function originPattern(url: string): string | null {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === "https:" || protocol === "http:" ? `${protocol}//${hostname}/*` : null;
  } catch {
    return null;
  }
}

/** A random, hard-to-guess ntfy topic: anyone who knows a topic can read it. */
export function randomTopic(
  random: (bytes: Uint8Array) => Uint8Array = (b) => crypto.getRandomValues(b),
): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = random(new Uint8Array(20));
  return `tw-${[...bytes].map((byte) => alphabet[byte % alphabet.length]).join("")}`;
}
