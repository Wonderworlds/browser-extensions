import type { PageAnalysis, Selectors } from "@/lib/model";
import { analysePage } from "@/lib/page/analyse";

const TIMEOUT_MS = 10_000;
const MAX_LENGTH = 8_000_000;

/** Analyses another page of the same site without opening it: no script of it runs. */
export async function readElsewhere(
  url: string,
  selectors: Selectors,
  origin = location.origin,
): Promise<PageAnalysis | null> {
  if (new URL(url).origin !== origin) {
    return null;
  }
  const answer = await fetch(url, {
    credentials: "same-origin",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!answer.ok || !answer.headers.get("content-type")?.includes("html")) {
    return null;
  }
  const html = await answer.text();
  return html.length > MAX_LENGTH
    ? null
    : analysePage(new DOMParser().parseFromString(html, "text/html"), url, selectors);
}
