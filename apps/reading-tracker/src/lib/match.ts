import type { Library, PageAnalysis, Work } from "./model";
import { titleKey } from "./text";

export interface Match {
  work: Work;
  reason: "externalId" | "title" | "altTitle";
}

const titlesOf = (item: { title: string | null; altTitles: readonly string[] }): string[] =>
  [item.title ?? "", ...item.altTitles].map(titleKey).filter((key) => key.length > 1);

/** Works that are the one of the page for the same identifier or an identical title, best first. */
export function findMatches(
  library: Library,
  page: Pick<PageAnalysis, "title" | "altTitles" | "externalIds">,
): Match[] {
  const pageTitles = new Set(titlesOf(page));
  const pageTitle = titleKey(page.title ?? "");
  const found: Match[] = [];
  for (const work of Object.values(library.works)) {
    const shared = Object.entries(page.externalIds).some(
      ([name, value]) => work.externalIds[name] === value,
    );
    if (shared) {
      found.push({ work, reason: "externalId" });
    } else if (pageTitle && titleKey(work.title) === pageTitle) {
      found.push({ work, reason: "title" });
    } else if (titlesOf(work).some((title) => pageTitles.has(title))) {
      found.push({ work, reason: "altTitle" });
    }
  }
  const rank = { externalId: 0, title: 1, altTitle: 2 };
  return found.toSorted((a, b) => rank[a.reason] - rank[b.reason]);
}

const words = (title: string) =>
  new Set(
    titleKey(title)
      .split(" ")
      .filter((word) => word.length > 2),
  );

/** Works with a close title, for "Suggestions": best first, at most `max`. */
export function suggestWorks(library: Library, titles: readonly string[], max = 3): Work[] {
  const wanted = titles.map(words).filter((set) => set.size > 0);
  const score = (work: Work) =>
    Math.max(
      0,
      ...[work.title, ...work.altTitles].map(words).flatMap((own) =>
        wanted.map((set) => {
          const common = [...own].filter((word) => set.has(word)).length;
          return common / Math.max(1, Math.min(own.size, set.size));
        }),
      ),
    );
  return Object.values(library.works)
    .map((work) => ({ work, score: score(work) }))
    .filter((item) => item.score >= 0.5)
    .toSorted((a, b) => b.score - a.score || (b.work.lastReadAt ?? 0) - (a.work.lastReadAt ?? 0))
    .slice(0, max)
    .map((item) => item.work);
}
