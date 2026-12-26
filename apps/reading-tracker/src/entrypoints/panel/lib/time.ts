import { browser } from "wxt/browser";

const STEPS = [
  ["year", 31_536_000_000],
  ["month", 2_592_000_000],
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
] as const;

/** "2 hr. ago", "yesterday", in the browser's language. */
export function timeAgo(at: number, now: number): string {
  const format = new Intl.RelativeTimeFormat(browser.i18n.getUILanguage() || "en", {
    numeric: "auto",
    style: "short",
  });
  const elapsed = Math.max(0, now - at);
  for (const [unit, size] of STEPS) {
    if (elapsed >= size) {
      return format.format(-Math.floor(elapsed / size), unit);
    }
  }
  return format.format(0, "minute");
}
