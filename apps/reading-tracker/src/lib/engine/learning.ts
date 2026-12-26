import type { Library, Source } from "../model";
import { messaging } from "../protocol";
import type { TabState } from "../tab-state";
import { findTracked, keyOf, learn } from "./facts";
import { transact } from "./store";
import { toContent } from "./view";

/**
 * Number of chapters of a work just opened: read once on the work's own page, when the chapter
 * page does not say it. One request to the site being read, per work and browser session.
 */

const asked = new Set<string>();

/** Page of the work to read, null when nothing is missing or when it is the displayed one. */
export function pageToLearn(
  library: Library,
  { analysis, siteId, workId }: TabState,
): Source | null {
  const key = analysis && keyOf(analysis);
  if (!analysis || !siteId || !workId || !key || analysis.kind !== "chapter") {
    return null;
  }
  const source = findTracked(library, siteId, key)?.source;
  const url = source ? new URL(source.url) : null;
  return source &&
    source.total === null &&
    url?.origin === analysis.origin &&
    source.url !== analysis.url
    ? source
    : null;
}

export async function learnTotal(tabId: number): Promise<void> {
  const source = await transact(async (transaction) =>
    pageToLearn(await transaction.library(), await transaction.tab(tabId)),
  );
  if (!source || asked.has(source.url)) {
    return;
  }
  asked.add(source.url);
  const answer = await toContent(tabId, (target) =>
    messaging.sendMessage("content.learn", { url: source.url }, target),
  );
  const page = answer?.value;
  if (!page || keyOf(page) !== source.key) {
    return;
  }
  await transact(async (transaction) => {
    const found = findTracked(await transaction.library(), source.siteId, source.key);
    if (found) {
      await transaction.run([learn(found.work.id, found.source, page)]);
    }
  });
}
