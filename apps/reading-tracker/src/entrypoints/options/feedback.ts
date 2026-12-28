import type { BrowserName } from "@/lib/target";

const REPOSITORY = "https://github.com/Wonderworlds/browser-extensions/issues";

/** Only the version and the browser are sent: never a site, a work or anything about the user. */
export function proposeUrl(version: string, browserName: BrowserName): string {
  const query = new URLSearchParams({
    template: "reading-tracker.yml",
    version,
    browser: browserName,
  });
  return `${REPOSITORY}/new?${query}`;
}

/** By title, not by label: the list works even if the label was never created on GitHub. */
export const PROPOSALS_URL = `${REPOSITORY}?q=${encodeURIComponent('is:issue "Reading Tracker" in:title')}`;
