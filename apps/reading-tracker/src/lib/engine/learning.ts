import type { Library, Source } from "../model";
import { messaging } from "../protocol";
import type { TabState } from "../tab-state";
import { findTracked, keyOf, learn } from "./facts";
import { learnedItem, MAX_LEARNED } from "./memory";
import { transact } from "./store";
import { toContent } from "./view";

/**
 * Number of chapters and authors of a work just opened: read once on the work's own page, when
 * they are not known. One request to the site being read, per work and browser session.
 */

/** Page of the work to read, null when nothing is missing or when it is the displayed one. */
export function pageToLearn(
  library: Library,
  { analysis, siteId, workId }: TabState,
): Source | null {
  const key = analysis && keyOf(analysis);
  if (!analysis || !siteId || !workId || !key || analysis.kind !== "chapter") {
    return null;
  }
  const { work, source } = findTracked(library, siteId, key) ?? {};
  const url = source ? new URL(source.url) : null;
  return source &&
    (source.total === null || work?.authors === null) &&
    url?.origin === analysis.origin &&
    source.url !== analysis.url
    ? source
    : null;
}

export async function learnWork(tabId: number): Promise<void> {
  const source = await transact(tabId, async (transaction) => {
    const found = pageToLearn(await transaction.library(), await transaction.tab(tabId));
    const known = found ? await learnedItem.getValue() : [];
    if (!found || known.includes(found.url)) {
      return null;
    }
    await learnedItem.setValue([...known, found.url].slice(-MAX_LEARNED));
    return found;
  });
  if (!source) {
    return;
  }
  const answer = await toContent(tabId, (target) =>
    messaging.sendMessage("content.learn", { url: source.url }, target),
  );
  const page = answer?.value;
  if (!page || keyOf(page) !== source.key) {
    return;
  }
  await transact(tabId, async (transaction) => {
    const found = findTracked(await transaction.library(), source.siteId, source.key);
    if (found) {
      await transaction.run([learn(found.work.id, found.source, page)]);
    }
  });
}

/** Pages already read for their tags: closing and opening the form does not ask the site again. */
const readTags = new Map<string, string[]>();
const MAX_READ = 500;

/** Genres and tags of a work: from the page displayed, else from the work's own page. */
export async function siteTags(tabId: number, url?: string): Promise<string[] | null> {
  const { analysis } = await transact(tabId, (transaction) => transaction.tab(tabId));
  if (url === undefined && analysis && analysis.tags.length > 0) {
    return analysis.tags;
  }
  const page = url ?? analysis?.workUrl;
  if (!page || (url === undefined && page === analysis?.url)) {
    return url === undefined ? [] : null;
  }
  const known = readTags.get(page);
  if (known) {
    return known;
  }
  const answer = await toContent(tabId, (target) =>
    messaging.sendMessage("content.learn", { url: page }, target),
  );
  const tags = answer?.value?.tags;
  if (!tags) {
    return null;
  }
  if (readTags.size >= MAX_READ) {
    readTags.clear();
  }
  readTags.set(page, tags);
  return tags;
}
